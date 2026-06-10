import {
  listProjectTargetPreferencesParamsJsonSchema,
  parseListProjectTargetPreferencesParams,
  parseUpsertProjectTargetPreferenceParams,
  upsertProjectTargetPreferenceParamsJsonSchema
} from "../../domain/schemas/project-target-preferences.js"
import {
  listProjectTargetPreferences,
  upsertProjectTargetPreference
} from "../../huly/operations/project-target-preferences.js"
import { createToolHandler, type RegisteredTool } from "./registry.js"

const CATEGORY = "projects" as const

export const projectTargetPreferenceTools: ReadonlyArray<RegisteredTool> = [
  {
    name: "list_project_target_preferences",
    description:
      "List tracker ProjectTargetPreference documents, sorted by most recently used. Omit project to list recent preferences across projects, or pass a project identifier to inspect one project's preference. Each item includes preferenceId, attachedTo project space ID, usedOn timestamp, and SDK-open props.",
    category: CATEGORY,
    inputSchema: listProjectTargetPreferencesParamsJsonSchema,
    handler: createToolHandler(
      "list_project_target_preferences",
      parseListProjectTargetPreferencesParams,
      listProjectTargetPreferences
    )
  },
  {
    name: "upsert_project_target_preference",
    description:
      "Create or update the tracker ProjectTargetPreference for a project. The project identifier resolves to ProjectTargetPreference.attachedTo; usedOn is set from Effect.Clock; props are optional SDK-open key/value entries merged by key.",
    category: CATEGORY,
    inputSchema: upsertProjectTargetPreferenceParamsJsonSchema,
    handler: createToolHandler(
      "upsert_project_target_preference",
      parseUpsertProjectTargetPreferenceParams,
      upsertProjectTargetPreference
    )
  }
]
