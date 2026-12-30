import { contextScenario } from "./context-scenarios.mjs"
import { compactScenario } from "./compact-scenarios.mjs"
import { searchRankingScenario } from "./search-scenarios.mjs"
import { schemaLookupScenario } from "./schema-lookup.mjs"
import { stateScenarios } from "./state-scenarios.mjs"

export const candidateScenarios = [searchRankingScenario, schemaLookupScenario, ...stateScenarios, compactScenario, contextScenario]
