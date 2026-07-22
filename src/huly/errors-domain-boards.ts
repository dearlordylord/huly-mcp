/**
 * Board domain error union, split out of errors-domain to keep the aggregate
 * module within size limits. Composed back into HulyDomainError.
 *
 * @module
 */
import { Schema } from "effect"

import {
  BoardArchivedCardDeleteError,
  BoardCardIdentifierAmbiguousError,
  BoardCardNotFoundError,
  BoardIdentifierAmbiguousError,
  BoardLabelIdentifierAmbiguousError,
  BoardLabelNotFoundError,
  BoardMenuPageIdentifierAmbiguousError,
  BoardMenuPageNotFoundError,
  BoardModelSequenceMissingError,
  BoardMutationUnsupportedError,
  BoardNotFoundError,
  BoardProjectTypeIdentifierAmbiguousError,
  BoardProjectTypeNotFoundError,
  BoardSavedViewIdentifierAmbiguousError,
  BoardSavedViewNotFoundError,
  BoardStatusIdentifierAmbiguousError,
  BoardStatusNotFoundError,
  BoardTaskTypeIdentifierAmbiguousError,
  BoardTaskTypeNotFoundError,
  BoardViewletIdentifierAmbiguousError,
  BoardViewletNotFoundError
} from "./errors-boards.js"

export const BoardDomainError = Schema.Union(
  BoardNotFoundError,
  BoardIdentifierAmbiguousError,
  BoardCardNotFoundError,
  BoardCardIdentifierAmbiguousError,
  BoardProjectTypeNotFoundError,
  BoardProjectTypeIdentifierAmbiguousError,
  BoardTaskTypeNotFoundError,
  BoardTaskTypeIdentifierAmbiguousError,
  BoardStatusNotFoundError,
  BoardStatusIdentifierAmbiguousError,
  BoardArchivedCardDeleteError,
  BoardModelSequenceMissingError,
  BoardMutationUnsupportedError,
  BoardLabelNotFoundError,
  BoardLabelIdentifierAmbiguousError,
  BoardSavedViewNotFoundError,
  BoardSavedViewIdentifierAmbiguousError,
  BoardMenuPageNotFoundError,
  BoardMenuPageIdentifierAmbiguousError,
  BoardViewletNotFoundError,
  BoardViewletIdentifierAmbiguousError
)

export type BoardDomainError = Schema.Schema.Type<typeof BoardDomainError>
