import type { Card as HulyCard, CardSpace as HulyCardSpace, MasterTag as HulyMasterTag } from "@hcengineering/card"
import {
  type Data,
  type Doc,
  type DocumentQuery,
  type DocumentUpdate,
  generateId,
  type Ref,
  SortingOrder
} from "@hcengineering/core"
import { makeRank } from "@hcengineering/rank"
import { Effect } from "effect"

import type {
  CardDetail,
  CardSpaceSummary,
  CardSummary,
  CreateCardParams,
  CreateCardResult,
  DeleteCardParams,
  DeleteCardResult,
  GetCardParams,
  ListCardSpacesParams,
  ListCardSpacesResult,
  ListCardsParams,
  ListCardsResult,
  ListCardVersionsParams,
  ListCardVersionsResult,
  ListMasterTagsParams,
  ListMasterTagsResult,
  MasterTagSummary,
  UpdateCardParams,
  UpdateCardResult
} from "../../domain/schemas/cards.js"
import { UPDATE_CARD_FIELDS } from "../../domain/schemas/cards.js"
import { CardId, CardSpaceId, MasterTagId } from "../../domain/schemas/shared.js"
import { HulyClient, type HulyClientError } from "../client.js"
import { CardNotFoundError, CardSpaceNotFoundError } from "../errors.js"
import type { MasterTagNotFoundError, NoUpdateFieldsError } from "../errors.js"
import { cardPlugin } from "../huly-plugins.js"
import { fetchMasterTagsForSpace, findMasterTag, masterTagDisplayName } from "./card-master-tags.js"
import {
  cardBaseId,
  cardVersionFields,
  cardVersionNumber,
  toCardVersionSummary,
  type VersionableCardDoc
} from "./cards-versions.js"
import { clearTextAsEmptyString } from "./clear-field-updates.js"
import { listTotal, optionalCount } from "./counts.js"
import { renderMarkdownPreservingNativeReferences } from "./native-reference-markup.js"
import { clampLimit, escapeLikeWildcards, findByNameOrId, hulyQuery } from "./query-helpers.js"
import { toClassRef, toRef } from "./sdk-boundary.js"
import { type DirectUpdateEntry, mergeUpdateEntries, requireUpdateFields } from "./update-guards.js"

type ListCardSpacesError = HulyClientError

type ListMasterTagsError =
  | HulyClientError
  | CardSpaceNotFoundError

type ListCardsError =
  | HulyClientError
  | CardSpaceNotFoundError
  | MasterTagNotFoundError

type GetCardError =
  | HulyClientError
  | CardSpaceNotFoundError
  | CardNotFoundError

type CreateCardError =
  | HulyClientError
  | CardSpaceNotFoundError
  | MasterTagNotFoundError
  | CardNotFoundError

type UpdateCardError =
  | HulyClientError
  | NoUpdateFieldsError
  | CardSpaceNotFoundError
  | CardNotFoundError

type DeleteCardError =
  | HulyClientError
  | CardSpaceNotFoundError
  | CardNotFoundError

type ListCardVersionsError =
  | HulyClientError
  | CardSpaceNotFoundError
  | CardNotFoundError

// --- Helpers ---

const findCardSpace = (
  identifier: string
): Effect.Effect<
  { cardSpace: HulyCardSpace; client: HulyClient["Type"] },
  CardSpaceNotFoundError | HulyClientError,
  HulyClient
> =>
  Effect.gen(function*() {
    const client = yield* HulyClient

    const cardSpace = yield* findByNameOrId(
      client,
      cardPlugin.class.CardSpace,
      { name: identifier, archived: false },
      { _id: toRef<HulyCardSpace>(identifier) }
    )

    if (cardSpace === undefined) {
      return yield* new CardSpaceNotFoundError({ identifier })
    }

    return { cardSpace, client }
  })

export const findCardSpaceAndCard = (
  params: { card: string; cardSpace: string }
): Effect.Effect<
  { card: HulyCard; cardSpace: HulyCardSpace; client: HulyClient["Type"] },
  CardSpaceNotFoundError | CardNotFoundError | HulyClientError,
  HulyClient
> =>
  Effect.gen(function*() {
    const { cardSpace, client } = yield* findCardSpace(params.cardSpace)

    const card = yield* findByNameOrId(
      client,
      cardPlugin.class.Card,
      { space: cardSpace._id, title: params.card },
      { space: cardSpace._id, _id: toRef<HulyCard>(params.card) }
    )

    if (card === undefined) {
      return yield* new CardNotFoundError({
        identifier: params.card,
        cardSpace: params.cardSpace
      })
    }

    return { card, cardSpace, client }
  })

// --- Operations ---

export const listCardSpaces = (
  params: ListCardSpacesParams
): Effect.Effect<ListCardSpacesResult, ListCardSpacesError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient

    const query: DocumentQuery<HulyCardSpace> = {}
    if (!params.includeArchived) {
      query.archived = false
    }

    const limit = clampLimit(params.limit)

    const spaces = yield* client.findAll<HulyCardSpace>(
      cardPlugin.class.CardSpace,
      query,
      {
        limit,
        sort: {
          name: SortingOrder.Ascending
        }
      }
    )

    const summaries: Array<CardSpaceSummary> = spaces.map((s) => ({
      id: CardSpaceId.make(s._id),
      name: s.name,
      description: s.description || undefined,
      types: s.types.map(String)
    }))

    return {
      cardSpaces: summaries,
      total: listTotal(spaces.total)
    }
  })

export const listMasterTags = (
  params: ListMasterTagsParams
): Effect.Effect<ListMasterTagsResult, ListMasterTagsError, HulyClient> =>
  Effect.gen(function*() {
    const { cardSpace, client } = yield* findCardSpace(params.cardSpace)

    const tags = yield* fetchMasterTagsForSpace(client, cardSpace)

    const summaries: Array<MasterTagSummary> = tags.map((t) => ({
      id: MasterTagId.make(t._id),
      name: masterTagDisplayName(t)
    }))

    return {
      masterTags: summaries,
      total: listTotal(summaries.length)
    }
  })

export const listCards = (
  params: ListCardsParams
): Effect.Effect<ListCardsResult, ListCardsError, HulyClient> =>
  Effect.gen(function*() {
    const { cardSpace, client } = yield* findCardSpace(params.cardSpace)

    const limit = clampLimit(params.limit)

    const query: DocumentQuery<HulyCard> = {
      space: cardSpace._id
    }

    if (params.type !== undefined) {
      const masterTag = yield* findMasterTag(client, cardSpace, params.type)
      query._class = masterTag._id
    }

    if (params.titleSearch !== undefined && params.titleSearch.trim() !== "") {
      query.title = { $like: `%${escapeLikeWildcards(params.titleSearch)}%` }
    }

    if (params.titleRegex !== undefined && params.titleRegex.trim() !== "") {
      query.title = { $regex: params.titleRegex }
    }

    if (params.contentSearch !== undefined && params.contentSearch.trim() !== "") {
      query.$search = params.contentSearch
    }

    const cards = yield* client.findAll<HulyCard>(
      cardPlugin.class.Card,
      query,
      {
        limit,
        sort: {
          modifiedOn: SortingOrder.Descending
        }
      }
    )

    const summaries: Array<CardSummary> = cards.map((c) => ({
      id: CardId.make(c._id),
      title: c.title,
      type: String(c._class),
      modifiedOn: c.modifiedOn
    }))

    return {
      cards: summaries,
      total: listTotal(cards.total)
    }
  })

export const getCard = (
  params: GetCardParams
): Effect.Effect<CardDetail, GetCardError, HulyClient> =>
  Effect.gen(function*() {
    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })

    const content: string | undefined = card.content
      ? yield* client.fetchMarkup(
        card._class,
        card._id,
        "content",
        card.content,
        "markdown"
      )
      : undefined

    const baseId = cardBaseId(card)

    return {
      id: CardId.make(card._id),
      title: card.title,
      content,
      type: String(card._class),
      parent: card.parent ? String(card.parent) : undefined,
      children: optionalCount(card.children),
      cardSpace: cardSpace.name,
      ...cardVersionFields(card),
      ...(baseId === undefined ? {} : { baseId: CardId.make(baseId) }),
      modifiedOn: card.modifiedOn,
      createdOn: card.createdOn
    }
  })

/**
 * List the version history of a card.
 *
 * Huly core versioning stores each version as a separate card sharing a common
 * `baseId`. Given any version, this resolves the base and returns all versions
 * (the referencing copies plus the base document) sorted by version number.
 * Cards whose type does not enable versioning resolve to a single entry.
 */
export const listCardVersions = (
  params: ListCardVersionsParams
): Effect.Effect<ListCardVersionsResult, ListCardVersionsError, HulyClient> =>
  Effect.gen(function*() {
    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })

    const effectiveBaseId = cardBaseId(card) ?? String(card._id)
    const limit = clampLimit(params.limit)

    const referencing = yield* client.findAll<VersionableCardDoc>(
      toClassRef<VersionableCardDoc>(cardPlugin.class.Card),
      hulyQuery<VersionableCardDoc>({
        space: cardSpace._id,
        baseId: toRef<Doc>(effectiveBaseId)
      }),
      { limit }
    )

    // The base document may store baseId=undefined rather than pointing at
    // itself, so fetch it directly to guarantee it is included in the chain.
    const base = yield* client.findOne<HulyCard>(
      cardPlugin.class.Card,
      hulyQuery<HulyCard>({ _id: toRef<HulyCard>(effectiveBaseId), space: cardSpace._id })
    )

    const merged = base === undefined ? [...referencing] : [...referencing, base]
    const versions = [...new Map(merged.map((doc) => [String(doc._id), doc] as const)).values()]
      .sort((left, right) => (cardVersionNumber(left) ?? 0) - (cardVersionNumber(right) ?? 0))
      .map(toCardVersionSummary)

    return {
      baseId: CardId.make(effectiveBaseId),
      versions,
      total: listTotal(versions.length)
    }
  })

export const createCard = (
  params: CreateCardParams
): Effect.Effect<CreateCardResult, CreateCardError, HulyClient> =>
  Effect.gen(function*() {
    const { cardSpace, client } = yield* findCardSpace(params.cardSpace)

    const masterTag = yield* findMasterTag(client, cardSpace, params.type)

    const cardId: Ref<HulyCard> = generateId()

    const lastCard = yield* client.findOne<HulyCard>(
      cardPlugin.class.Card,
      { space: cardSpace._id },
      { sort: { rank: SortingOrder.Descending } }
    )
    const rank = makeRank(lastCard?.rank, undefined)

    // Card.content is non-nullable MarkupBlobRef — always upload content
    const renderedContent = renderMarkdownPreservingNativeReferences(params.content ?? "", client.markupUrlConfig)
    const contentMarkupRef = yield* client.uploadMarkup(
      masterTag._id,
      cardId,
      "content",
      renderedContent.markup,
      renderedContent.format
    )

    type CardParentData = {
      parentRef: Ref<HulyCard> | null
      parentInfo: Array<{ _id: Ref<HulyCard>; _class: Ref<HulyMasterTag>; title: string }>
    }
    const parentParam = params.parent
    const { parentInfo, parentRef }: CardParentData = parentParam !== undefined
      ? yield* Effect.gen(function*() {
        const parentCard = yield* findByNameOrId(
          client,
          cardPlugin.class.Card,
          { space: cardSpace._id, title: parentParam },
          { space: cardSpace._id, _id: toRef<HulyCard>(parentParam) }
        )
        if (parentCard === undefined) {
          return yield* new CardNotFoundError({
            identifier: parentParam,
            cardSpace: cardSpace.name
          })
        }
        return {
          parentRef: parentCard._id,
          parentInfo: [
            ...parentCard.parentInfo,
            { _id: parentCard._id, _class: parentCard._class, title: parentCard.title }
          ]
        }
      })
      : { parentRef: null, parentInfo: [] }

    const cardData: Data<HulyCard> = {
      title: params.title,
      content: contentMarkupRef,
      blobs: {},
      parentInfo,
      parent: parentRef,
      rank
    }

    yield* client.createDoc(
      masterTag._id,
      cardSpace._id,
      cardData,
      cardId
    )

    return { id: CardId.make(cardId), title: params.title }
  })

export const updateCard = (
  params: UpdateCardParams
): Effect.Effect<UpdateCardResult, UpdateCardError, HulyClient> =>
  Effect.gen(function*() {
    yield* requireUpdateFields("update_card", params, UPDATE_CARD_FIELDS)

    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })

    type UpdateCardField = typeof UPDATE_CARD_FIELDS[number]
    type UpdateCardEntries = {
      readonly [Field in UpdateCardField]: Effect.Effect<
        DirectUpdateEntry<UpdateCardField, DocumentUpdate<HulyCard>, Field>,
        HulyClientError
      >
    }
    const updateEntries = {
      title: Effect.succeed(params.title === undefined ? {} : { title: params.title }),
      content: Effect.gen(function*() {
        if (params.content === undefined) return {}
        const content = clearTextAsEmptyString(params.content)
        const renderedContent = renderMarkdownPreservingNativeReferences(content, client.markupUrlConfig)
        // Card.content is non-nullable MarkupBlobRef (unlike Document.content which can be null).
        // Empty string clears the content blob rather than nulling the field.
        if (card.content) {
          yield* client.updateMarkup(card._class, card._id, "content", renderedContent.markup, renderedContent.format)
          return {}
        }
        const contentMarkupRef = yield* client.uploadMarkup(
          card._class,
          card._id,
          "content",
          renderedContent.markup,
          renderedContent.format
        )
        return { content: contentMarkupRef }
      })
    } satisfies UpdateCardEntries
    const updateOps: DocumentUpdate<HulyCard> = mergeUpdateEntries(yield* Effect.all(Object.values(updateEntries)))

    if (Object.keys(updateOps).length > 0) {
      yield* client.updateDoc(
        card._class,
        cardSpace._id,
        card._id,
        updateOps
      )
    }

    return { id: CardId.make(card._id), updated: true }
  })

export const deleteCard = (
  params: DeleteCardParams
): Effect.Effect<DeleteCardResult, DeleteCardError, HulyClient> =>
  Effect.gen(function*() {
    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })

    yield* client.removeDoc(
      card._class,
      cardSpace._id,
      card._id
    )

    return { id: CardId.make(card._id), deleted: true }
  })
