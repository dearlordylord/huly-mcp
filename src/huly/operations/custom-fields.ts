import type { AnyAttribute, Class, Doc, Ref } from "@hcengineering/core"
import { ClassifierKind, SortingOrder } from "@hcengineering/core"
import { Effect, Either } from "effect"

import type {
  ArrayCustomFieldTypeDetails,
  CustomFieldInfo,
  CustomFieldTypeName,
  CustomFieldValue,
  EmptyCustomFieldTypeDetails,
  EnumCustomFieldTypeDetails,
  GetCustomFieldValuesParams,
  ListCustomFieldsParams,
  PrimitiveCustomFieldTypeName,
  RefCustomFieldTypeDetails,
  SetCustomFieldParams,
  SetCustomFieldResult,
  UnknownCustomFieldTypeDetails
} from "../../domain/schemas/custom-fields.js"
import { CUSTOM_FIELDS_DEFAULT_LIMIT } from "../../domain/schemas/custom-fields.js"
import { CustomFieldId, ObjectClassName } from "../../domain/schemas/shared.js"
import { HulyClient, type HulyClientError } from "../client.js"
import { CustomFieldNotFoundError, CustomFieldObjectNotFoundError } from "../errors-custom-fields.js"
import { hulyCustomFieldTypeNameFromClass } from "../huly-attribute-types.js"
import { decodeHulyModelLabelTail } from "../huly-labels.js"
import { core } from "../huly-plugins.js"
import { clampLimit } from "./query-helpers.js"
import { toRef } from "./sdk-boundary.js"

type ListCustomFieldsError = HulyClientError
type GetCustomFieldValuesError = HulyClientError | CustomFieldObjectNotFoundError
type SetCustomFieldError = HulyClientError | CustomFieldNotFoundError | CustomFieldObjectNotFoundError

type JsonMap = Record<string, unknown>

type TypeDescriptor =
  | { readonly typeName: PrimitiveCustomFieldTypeName; readonly typeDetails: EmptyCustomFieldTypeDetails }
  | { readonly typeName: "enum"; readonly typeDetails: EnumCustomFieldTypeDetails }
  | { readonly typeName: "array"; readonly typeDetails: ArrayCustomFieldTypeDetails }
  | { readonly typeName: "ref"; readonly typeDetails: RefCustomFieldTypeDetails }
  | { readonly typeName: "unknown"; readonly typeDetails: UnknownCustomFieldTypeDetails }

interface DecodedCustomFieldAttribute {
  readonly id: CustomFieldId
  readonly name: string
  readonly label: string
  readonly ownerClassId: ObjectClassName
  readonly typeDescriptor: TypeDescriptor
}

interface DecodedClassInfo {
  readonly label: string
  readonly kind: number
}

interface DecodedCustomFieldDocument {
  readonly values: JsonMap
  readonly space: Doc["space"]
}

// Huly plugin constants are compatible with Ref<Class<Doc>> at runtime; the SDK types are narrower than usage here.
// eslint-disable-next-line no-restricted-syntax -- SDK boundary cast for class document queries
const classRef = core.class.Class as Ref<Class<Doc>>

const decodeSdkRecord = (value: unknown): JsonMap => {
  // Huly SDK documents expose dynamic metadata fields not represented in the generated TS types.
  // This cast is contained here so feature logic does not operate on raw unknown values directly.
  // eslint-disable-next-line no-restricted-syntax -- SDK boundary cast contained in one adapter
  return value as JsonMap
}

const modelLabelOrDefault = (value: unknown, fallback: string): string =>
  Either.getOrElse(decodeHulyModelLabelTail(value), () => fallback)

const decodeTypeDescriptor = (value: unknown): TypeDescriptor => {
  const record = decodeSdkRecord(value)
  const typeName = hulyCustomFieldTypeNameFromClass(record._class)

  switch (typeName) {
    case "string":
    case "number":
    case "boolean":
    case "date":
    case "markup":
      return { typeName, typeDetails: {} }
    case "enum":
      return { typeName, typeDetails: { ...record, enumRef: record.of } }
    case "array":
      return { typeName, typeDetails: { ...record, of: record.of } }
    case "ref":
      return { typeName, typeDetails: { ...record, to: record.to } }
    case "unknown":
      return { typeName, typeDetails: record }
  }
}

const decodeCustomFieldAttribute = (attr: AnyAttribute): DecodedCustomFieldAttribute => ({
  id: CustomFieldId.make(String(attr._id)),
  name: attr.name,
  label: modelLabelOrDefault(attr.label, attr.name),
  ownerClassId: ObjectClassName.make(String(attr.attributeOf)),
  typeDescriptor: decodeTypeDescriptor(attr.type)
})

const decodeClassInfo = (value: Doc): DecodedClassInfo => {
  const record = decodeSdkRecord(value)
  const kind = typeof record.kind === "number" ? record.kind : ClassifierKind.CLASS
  return {
    label: modelLabelOrDefault(record.label, String(value._id)),
    kind
  }
}

const decodeCustomFieldDocument = (doc: Doc): DecodedCustomFieldDocument => ({
  values: decodeSdkRecord(doc),
  space: doc.space
})

const resolveClassInfo = (
  client: HulyClient["Type"],
  classId: ObjectClassName
): Effect.Effect<DecodedClassInfo, HulyClientError> =>
  Effect.gen(function*() {
    const cls = yield* client.findOne<Doc>(
      classRef,
      { _id: toRef<Doc>(classId) }
    )
    return cls !== undefined
      ? decodeClassInfo(cls)
      : { label: classId, kind: ClassifierKind.CLASS }
  })

const batchResolveClassLabels = (
  client: HulyClient["Type"],
  classIds: ReadonlyArray<ObjectClassName>
): Effect.Effect<Map<ObjectClassName, string>, HulyClientError> =>
  Effect.gen(function*() {
    if (classIds.length === 0) return new Map()

    const classes = yield* client.findAll<Doc>(
      classRef,
      { _id: { $in: classIds.map(toRef<Doc>) } }
    )

    const labels = new Map<ObjectClassName, string>()
    for (const cls of classes) {
      const classId = ObjectClassName.make(String(cls._id))
      labels.set(classId, decodeClassInfo(cls).label)
    }
    for (const classId of classIds) {
      if (!labels.has(classId)) {
        labels.set(classId, classId)
      }
    }
    return labels
  })

// Huly stores date custom fields as a Unix-millisecond number. Accept either an
// epoch-millisecond string or an ISO/date string (e.g. "2026-07-24"); fall back
// to the raw string only when neither parses, so unparseable input is visible
// rather than silently written as NaN.
const parseDateValue = (value: string): number | string => {
  const numeric = Number(value)
  if (!Number.isNaN(numeric)) return numeric
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? value : parsed
}

const parseValueForType = (value: string, typeName: CustomFieldTypeName): unknown => {
  switch (typeName) {
    case "number": {
      const num = Number(value)
      return Number.isNaN(num) ? value : num
    }
    case "date":
      return parseDateValue(value)
    case "boolean":
      return value.toLowerCase() === "true"
    default:
      return value
  }
}

// batchResolveClassLabels returns a label for every requested owner id (a decoded class label, or
// the id itself as a fallback), and callers only look up owner ids drawn from that same requested
// set, so the nullish branch here is a type-guard for `Map.get`'s `| undefined` return.
const labelForOwner = (labels: ReadonlyMap<ObjectClassName, string>, ownerClassId: ObjectClassName): string => {
  const label = labels.get(ownerClassId)
  /* v8 ignore start -- unreachable: every owner id is a key in the resolved label map */
  if (label === undefined) return ownerClassId
  /* v8 ignore stop */
  return label
}

const toCustomFieldInfo = (
  attr: DecodedCustomFieldAttribute,
  ownerLabel: string
): CustomFieldInfo => {
  const base = {
    id: attr.id,
    name: attr.name,
    label: attr.label,
    ownerClassId: attr.ownerClassId,
    ownerLabel
  }

  switch (attr.typeDescriptor.typeName) {
    case "enum":
      return {
        ...base,
        type: "enum",
        typeDetails: attr.typeDescriptor.typeDetails
      }
    case "array":
      return {
        ...base,
        type: "array",
        typeDetails: attr.typeDescriptor.typeDetails
      }
    case "ref":
      return {
        ...base,
        type: "ref",
        typeDetails: attr.typeDescriptor.typeDetails
      }
    case "unknown":
      return {
        ...base,
        type: "unknown",
        typeDetails: attr.typeDescriptor.typeDetails
      }
    default:
      return {
        ...base,
        type: attr.typeDescriptor.typeName,
        typeDetails: {}
      }
  }
}

export const listCustomFields = (
  params: ListCustomFieldsParams
): Effect.Effect<Array<CustomFieldInfo>, ListCustomFieldsError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const limit = clampLimit(params.limit ?? CUSTOM_FIELDS_DEFAULT_LIMIT)

    const query: Record<string, unknown> = { isCustom: true }
    if (params.targetClass !== undefined) {
      query.attributeOf = params.targetClass
    }

    const customAttrs = yield* client.findAll<AnyAttribute>(
      core.class.Attribute,
      query,
      { limit, sort: { modifiedOn: SortingOrder.Descending } }
    )

    const decodedAttrs = customAttrs.map(decodeCustomFieldAttribute)
    const ownerLabels = yield* batchResolveClassLabels(
      client,
      [...new Set(decodedAttrs.map((attr) => attr.ownerClassId))]
    )

    return decodedAttrs.map((attr) => toCustomFieldInfo(attr, labelForOwner(ownerLabels, attr.ownerClassId)))
  })

export const getCustomFieldValues = (
  params: GetCustomFieldValuesParams
): Effect.Effect<Array<CustomFieldValue>, GetCustomFieldValuesError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const objectClassRef = toRef<Class<Doc>>(params.objectClass)
    const objectRef = toRef<Doc>(params.objectId)

    const [doc, customAttrs] = yield* Effect.all([
      client.findOne<Doc>(objectClassRef, { _id: objectRef }),
      client.findAll<AnyAttribute>(core.class.Attribute, { isCustom: true })
    ])

    if (doc === undefined) {
      return yield* new CustomFieldObjectNotFoundError({
        objectId: params.objectId,
        objectClass: params.objectClass
      })
    }

    const decodedDoc = decodeCustomFieldDocument(doc)
    const docKeys = new Set(Object.keys(decodedDoc.values))

    return customAttrs
      .map(decodeCustomFieldAttribute)
      .filter((attr) => docKeys.has(attr.name))
      .map((attr) => ({
        fieldId: attr.id,
        label: attr.label,
        value: decodedDoc.values[attr.name],
        type: attr.typeDescriptor.typeName
      }))
  })

export const setCustomField = (
  params: SetCustomFieldParams
): Effect.Effect<SetCustomFieldResult, SetCustomFieldError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const objectClassRef = toRef<Class<Doc>>(params.objectClass)
    const objectRef = toRef<Doc>(params.objectId)

    const [attr, doc] = yield* Effect.all([
      client.findOne<AnyAttribute>(
        core.class.Attribute,
        { _id: toRef<AnyAttribute>(params.fieldId), isCustom: true }
      ),
      client.findOne<Doc>(objectClassRef, { _id: objectRef })
    ])

    if (attr === undefined) {
      return yield* new CustomFieldNotFoundError({ identifier: params.fieldId })
    }

    if (doc === undefined) {
      return yield* new CustomFieldObjectNotFoundError({
        objectId: params.objectId,
        objectClass: params.objectClass
      })
    }

    const decodedAttr = decodeCustomFieldAttribute(attr)
    const parsedValue = parseValueForType(params.value, decodedAttr.typeDescriptor.typeName)
    const decodedDoc = decodeCustomFieldDocument(doc)
    const ownerInfo = yield* resolveClassInfo(client, decodedAttr.ownerClassId)

    if (ownerInfo.kind === ClassifierKind.MIXIN) {
      // Huly updateMixin expects the mixin class as Ref<Class<Doc>>. Brands are erased at runtime.
      // eslint-disable-next-line no-restricted-syntax -- SDK boundary cast for mixin class ref
      const mixinRef = toRef<Doc>(decodedAttr.ownerClassId) as Ref<Class<Doc>>
      yield* client.updateMixin(
        objectRef,
        objectClassRef,
        decodedDoc.space,
        mixinRef,
        {
          [decodedAttr.name]: parsedValue
        }
      )
    } else {
      yield* client.updateDoc(
        toRef<Class<Doc>>(decodedAttr.ownerClassId),
        decodedDoc.space,
        objectRef,
        { [decodedAttr.name]: parsedValue }
      )
    }

    return {
      objectId: params.objectId,
      fieldId: decodedAttr.id,
      label: decodedAttr.label,
      value: parsedValue,
      updated: true
    }
  })
