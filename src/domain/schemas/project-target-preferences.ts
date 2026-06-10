import { JSONSchema, Schema } from "effect"

import type { ListTotal } from "./shared.js"
import { DEFAULT_LIMIT, DocId, LimitParam, NonEmptyString, ProjectIdentifier, SpaceId, Timestamp } from "./shared.js"

export const ProjectTargetPreferenceId = DocId.pipe(Schema.brand("ProjectTargetPreferenceId"))
export type ProjectTargetPreferenceId = Schema.Schema.Type<typeof ProjectTargetPreferenceId>

export const TrackerPreferencePropertyKey = NonEmptyString.pipe(Schema.brand("TrackerPreferencePropertyKey"))
export type TrackerPreferencePropertyKey = Schema.Schema.Type<typeof TrackerPreferencePropertyKey>

export const ProjectTargetPreferencePropertySchema = Schema.Struct({
  key: TrackerPreferencePropertyKey.annotations({
    description: "Preference property key. Huly stores arbitrary tracker preference keys here."
  }),
  value: Schema.Unknown.annotations({
    description: "SDK-open preference property value. Passed through to Huly without narrowing."
  })
}).annotations({
  title: "ProjectTargetPreferenceProperty",
  description: "One SDK-open ProjectTargetPreference props entry."
})
export type ProjectTargetPreferenceProperty = Schema.Schema.Type<typeof ProjectTargetPreferencePropertySchema>

export const ListProjectTargetPreferencesParamsSchema = Schema.Struct({
  project: Schema.optional(ProjectIdentifier.annotations({
    description: "Optional project identifier. Omit to list recent project target preferences across projects."
  })),
  limit: Schema.optional(
    LimitParam.annotations({
      description: `Maximum number of preferences to return (default: ${DEFAULT_LIMIT}).`
    })
  )
}).annotations({
  title: "ListProjectTargetPreferencesParams",
  description: "List Huly tracker ProjectTargetPreference documents, sorted by most recently used."
})
export type ListProjectTargetPreferencesParams = Schema.Schema.Type<typeof ListProjectTargetPreferencesParamsSchema>

export const UpsertProjectTargetPreferenceParamsSchema = Schema.Struct({
  project: ProjectIdentifier.annotations({
    description: "Project identifier whose ProjectTargetPreference should be created or updated."
  }),
  props: Schema.optional(
    Schema.Array(ProjectTargetPreferencePropertySchema).annotations({
      description:
        "Optional preference props to merge by key. Existing keys are replaced; other existing props are preserved."
    })
  )
}).annotations({
  title: "UpsertProjectTargetPreferenceParams",
  description:
    "Create or update the ProjectTargetPreference for a project. The operation always refreshes usedOn from Effect.Clock."
})
export type UpsertProjectTargetPreferenceParams = Schema.Schema.Type<typeof UpsertProjectTargetPreferenceParamsSchema>

export const ProjectTargetPreferenceSchema = Schema.Struct({
  preferenceId: ProjectTargetPreferenceId,
  attachedTo: SpaceId.annotations({
    description: "Raw project space ID stored in ProjectTargetPreference.attachedTo."
  }),
  project: Schema.optional(ProjectIdentifier),
  usedOn: Timestamp,
  props: Schema.Array(ProjectTargetPreferencePropertySchema)
}).annotations({
  title: "ProjectTargetPreference",
  description: "Huly tracker ProjectTargetPreference document."
})
export type ProjectTargetPreference = Schema.Schema.Type<typeof ProjectTargetPreferenceSchema>

export interface ListProjectTargetPreferencesResult {
  readonly preferences: ReadonlyArray<ProjectTargetPreference>
  readonly total: ListTotal
}

export interface UpsertProjectTargetPreferenceResult {
  readonly preference: ProjectTargetPreference
  readonly created: boolean
}

export const listProjectTargetPreferencesParamsJsonSchema = JSONSchema.make(ListProjectTargetPreferencesParamsSchema)
export const upsertProjectTargetPreferenceParamsJsonSchema = JSONSchema.make(UpsertProjectTargetPreferenceParamsSchema)

export const parseListProjectTargetPreferencesParams = Schema.decodeUnknown(ListProjectTargetPreferencesParamsSchema)
export const parseUpsertProjectTargetPreferenceParams = Schema.decodeUnknown(UpsertProjectTargetPreferenceParamsSchema)
