/**
 * Card versioning write operations (Huly core VersionableDoc).
 *
 * Creating a version snapshots a source version's content into a new card
 * sharing the same baseId with an incremented version number and isLatest set,
 * then demotes the previously latest version to readonly — matching the Huly
 * UI's "New version" action. Restore reuses the same machinery with an earlier
 * version as the content source, so it is non-destructive (later versions are
 * kept).
 *
 * @module
 */
import type { Card as HulyCard } from "@hcengineering/card"
import { type Data, type Doc, generateId, type Ref, SortingOrder, type Space } from "@hcengineering/core"
import { makeRank } from "@hcengineering/rank"
import { Effect } from "effect"

import type {
  CreateCardVersionParams,
  CreateCardVersionResult,
  RestoreCardVersionParams,
  RestoreCardVersionResult
} from "../../domain/schemas/cards.js"
import { CardId, MAX_LIMIT } from "../../domain/schemas/shared.js"
import type { HulyClient, HulyClientError, HulyClientOperations } from "../client.js"
import type { CardNotFoundError, CardSpaceNotFoundError } from "../errors.js"
import { CardVersioningNotEnabledError, CardVersionNotFoundError } from "../errors.js"
import { cardPlugin } from "../huly-plugins.js"
import {
  cardBaseId,
  type CardVersionChain,
  cardVersionNumber,
  fetchVersionChain,
  findCurrentLatest,
  type VersionableCardDoc
} from "./cards-versions.js"
import { findCardSpaceAndCard } from "./cards.js"
import { renderMarkdownPreservingNativeReferences } from "./native-reference-markup.js"
import { hulyQuery } from "./query-helpers.js"
import { toClassRef, toRef } from "./sdk-boundary.js"

type CardVersionWriteError =
  | HulyClientError
  | CardSpaceNotFoundError
  | CardNotFoundError
  | CardVersioningNotEnabledError

type RestoreCardVersionError = CardVersionWriteError | CardVersionNotFoundError

const isVersionedCard = (card: HulyCard): boolean =>
  cardVersionNumber(card) !== undefined || cardBaseId(card) !== undefined

const nextVersionNumber = (chain: CardVersionChain): number =>
  chain.versions.reduce((max, card) => Math.max(max, cardVersionNumber(card) ?? 0), 0) + 1

/**
 * Snapshot `source`'s content into a new latest version and demote `latest`.
 * The new card copies the source's title, parent, and content (re-uploaded to
 * the new card's own collab id so it is an independent blob).
 */
const snapshotAsNewVersion = (
  client: HulyClientOperations,
  space: Ref<Space>,
  chain: CardVersionChain,
  source: VersionableCardDoc,
  latest: VersionableCardDoc
): Effect.Effect<{ readonly newId: Ref<VersionableCardDoc>; readonly version: number }, HulyClientError> =>
  Effect.gen(function*() {
    const version = nextVersionNumber(chain)
    const newCardId: Ref<VersionableCardDoc> = generateId()
    const versionClass = toClassRef<VersionableCardDoc>(source._class)

    const sourceMarkdown = source.content
      ? yield* client.fetchMarkup(source._class, source._id, "content", source.content, "markdown")
      : ""
    const rendered = renderMarkdownPreservingNativeReferences(sourceMarkdown, client.markupUrlConfig)
    const content = yield* client.uploadMarkup(versionClass, newCardId, "content", rendered.markup, rendered.format)

    const lastCard = yield* client.findOne<HulyCard>(
      cardPlugin.class.Card,
      hulyQuery<HulyCard>({ space }),
      { sort: { rank: SortingOrder.Descending } }
    )

    const versionData: Data<VersionableCardDoc> = {
      title: source.title,
      content,
      blobs: {},
      parentInfo: source.parentInfo,
      parent: source.parent ?? null,
      rank: makeRank(lastCard?.rank, undefined),
      baseId: toRef<Doc>(chain.baseId),
      version,
      isLatest: true
    }
    yield* client.createDoc<VersionableCardDoc>(versionClass, space, versionData, newCardId)

    // Demote the previously latest version: the Huly UI marks superseded
    // versions readonly and clears isLatest.
    yield* client.updateDoc<VersionableCardDoc>(
      toClassRef<VersionableCardDoc>(latest._class),
      space,
      latest._id,
      { isLatest: false, readonly: true }
    )

    return { newId: newCardId, version }
  })

export const createCardVersion = (
  params: CreateCardVersionParams
): Effect.Effect<CreateCardVersionResult, CardVersionWriteError, HulyClient> =>
  Effect.gen(function*() {
    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })
    if (!isVersionedCard(card)) {
      return yield* new CardVersioningNotEnabledError({ identifier: params.card, cardSpace: cardSpace.name })
    }

    const chain = yield* fetchVersionChain(client, cardSpace._id, card, MAX_LIMIT)
    const latest = findCurrentLatest(chain.versions)
    /* v8 ignore start -- the chain always includes the resolved card, so latest is defined */
    if (latest === undefined) {
      return yield* new CardVersioningNotEnabledError({ identifier: params.card, cardSpace: cardSpace.name })
    }
    /* v8 ignore stop */

    const { newId, version } = yield* snapshotAsNewVersion(client, cardSpace._id, chain, latest, latest)

    return {
      id: CardId.make(newId),
      baseId: CardId.make(chain.baseId),
      version,
      previousVersionId: CardId.make(latest._id)
    }
  })

export const restoreCardVersion = (
  params: RestoreCardVersionParams
): Effect.Effect<RestoreCardVersionResult, RestoreCardVersionError, HulyClient> =>
  Effect.gen(function*() {
    const { card, cardSpace, client } = yield* findCardSpaceAndCard({
      card: params.card,
      cardSpace: params.cardSpace
    })
    if (!isVersionedCard(card)) {
      return yield* new CardVersioningNotEnabledError({ identifier: params.card, cardSpace: cardSpace.name })
    }

    const chain = yield* fetchVersionChain(client, cardSpace._id, card, MAX_LIMIT)
    const source = chain.versions.find((candidate) => cardVersionNumber(candidate) === params.version)
    if (source === undefined) {
      return yield* new CardVersionNotFoundError({
        version: params.version,
        card: params.card,
        cardSpace: cardSpace.name
      })
    }
    const latest = findCurrentLatest(chain.versions)
    /* v8 ignore start -- the chain always includes the resolved card, so latest is defined */
    if (latest === undefined) {
      return yield* new CardVersionNotFoundError({
        version: params.version,
        card: params.card,
        cardSpace: cardSpace.name
      })
    }
    /* v8 ignore stop */

    const { newId, version } = yield* snapshotAsNewVersion(client, cardSpace._id, chain, source, latest)

    return {
      id: CardId.make(newId),
      baseId: CardId.make(chain.baseId),
      version,
      previousVersionId: CardId.make(latest._id),
      restoredFromVersion: params.version
    }
  })
