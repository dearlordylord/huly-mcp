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
import type { Card as HulyCard } from "@hcengineering/card"
import type { VersionableDoc } from "@hcengineering/core"

import type { CardVersionSummary } from "../../domain/schemas/cards.js"
import { CardId } from "../../domain/schemas/shared.js"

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
