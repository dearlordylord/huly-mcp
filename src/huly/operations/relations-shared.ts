import type { Class, Doc, Ref, RelatedDocument } from "@hcengineering/core"
import { toRef } from "./sdk-boundary.js"

export const makeRelatedDocEntry = (id: string, _class: Ref<Class<Doc>>): RelatedDocument => ({
  _id: toRef<Doc>(id),
  _class: toRef<Class<Doc>>(_class)
})

export const hasRelationById = (arr: Array<RelatedDocument> | undefined, id: string): boolean =>
  arr?.some((r) => r._id === toRef<Doc>(id)) ?? false
