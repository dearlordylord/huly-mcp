/**
 * Card versioning helpers (Huly core VersionableDoc).
 *
 * Split from cards.ts to keep the card operations module within the line
 * budget. Cards whose type (master tag) enables versioning carry the
 * VersionableDoc fields `baseId`/`version`/`isLatest`; these are absent from
 * the Card SDK interface and omitted entirely on non-versioned cards, so they
 * are read defensively from the runtime document (CockroachDB may return null).
 *
 * @module
 */
import type { Card as HulyCard, CardSpace as HulyCardSpace } from "@hcengineering/card"
import type { Doc, Ref, VersionableDoc } from "@hcengineering/core"
import { Effect } from "effect"

import type { CardVersionSummary } from "../../domain/schemas/cards.js"
import { CardId } from "../../domain/schemas/shared.js"
import type { HulyClientError, HulyClientOperations } from "../client.js"
import { cardPlugin } from "../huly-plugins.js"
import { hulyQuery } from "./query-helpers.js"
import { toClassRef, toRef } from "./sdk-boundary.js"

// Cards whose type enables Huly core versioning also satisfy VersionableDoc.
export type VersionableCardDoc = HulyCard & VersionableDoc

export const cardVersionNumber = (card: HulyCard): number | undefined => {
  const raw = Reflect.get(card, "version")
  return typeof raw === "number" ? raw : undefined
}

export const cardBaseId = (card: HulyCard): string | undefined => {
  const raw = Reflect.get(card, "baseId")
  return typeof raw === "string" && raw.length > 0 ? raw : undefined
}

const cardIsLatest = (card: HulyCard): boolean | undefined => {
  const raw = Reflect.get(card, "isLatest")
  return typeof raw === "boolean" ? raw : undefined
}

const cardReadonly = (card: HulyCard): boolean | undefined => {
  const raw = Reflect.get(card, "readonly")
  return typeof raw === "boolean" ? raw : undefined
}

export const cardVersionFields = (
  card: HulyCard
): Pick<CardVersionSummary, "version" | "isLatest" | "readonly"> => {
  const version = cardVersionNumber(card)
  const isLatest = cardIsLatest(card)
  const readonly = cardReadonly(card)
  return {
    ...(version === undefined ? {} : { version }),
    ...(isLatest === undefined ? {} : { isLatest }),
    ...(readonly === undefined ? {} : { readonly })
  }
}

export const toCardVersionSummary = (card: HulyCard): CardVersionSummary => ({
  id: CardId.make(card._id),
  title: card.title,
  ...cardVersionFields(card),
  modifiedOn: card.modifiedOn,
  createdOn: card.createdOn
})

export interface CardVersionChain {
  readonly baseId: string
  readonly versions: ReadonlyArray<VersionableCardDoc>
}

/**
 * Resolve every version sharing a card's baseId.
 *
 * All versions reference the original card's id as `baseId` (the original
 * points at itself), so the referencing query already includes the base; the
 * direct lookup is a safety net for servers that leave the base's `baseId`
 * unset. Results are de-duplicated and sorted by version number ascending.
 */
export const fetchVersionChain = (
  client: HulyClientOperations,
  space: Ref<HulyCardSpace>,
  card: HulyCard,
  limit: number
): Effect.Effect<CardVersionChain, HulyClientError> =>
  Effect.gen(function*() {
    const effectiveBaseId = cardBaseId(card) ?? String(card._id)

    const referencing = yield* client.findAll<VersionableCardDoc>(
      toClassRef<VersionableCardDoc>(cardPlugin.class.Card),
      hulyQuery<VersionableCardDoc>({ space, baseId: toRef<Doc>(effectiveBaseId) }),
      { limit }
    )

    const base = yield* client.findOne<VersionableCardDoc>(
      toClassRef<VersionableCardDoc>(cardPlugin.class.Card),
      hulyQuery<VersionableCardDoc>({ _id: toRef<VersionableCardDoc>(effectiveBaseId), space })
    )

    const merged = base === undefined ? [...referencing] : [...referencing, base]
    const versions = [...new Map(merged.map((doc) => [String(doc._id), doc] as const)).values()]
      .sort((left, right) => (cardVersionNumber(left) ?? 0) - (cardVersionNumber(right) ?? 0))

    return { baseId: effectiveBaseId, versions }
  })

/** The current editable version: the one flagged isLatest, else the highest-numbered. */
export const findCurrentLatest = (
  versions: ReadonlyArray<VersionableCardDoc>
): VersionableCardDoc | undefined => versions.find((card) => cardIsLatest(card) === true) ?? versions.at(-1)
