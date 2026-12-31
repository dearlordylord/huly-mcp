import { describe, it } from "@effect/vitest"
import type {
  Attribute,
  Class,
  Doc,
  FindResult,
  PersonId,
  Ref,
  Space,
  Status,
  StatusCategory
} from "@hcengineering/core"
import { type Issue as HulyIssue, type Project as HulyProject, TimeReportDayType } from "@hcengineering/tracker"
import { Effect, Result, Schema } from "effect"
import { expect } from "vitest"

import { type ListIssuesInput, ListIssuesParamsSchema } from "../../../src/domain/schemas/issues.js"
import { HulyClient, type HulyClientOperations } from "../../../src/huly/client.js"
import { core, task, tracker } from "../../../src/huly/huly-plugins.js"
import { listIssues as listIssuesOperation } from "../../../src/huly/operations/issues.js"
import { projectIdentifier } from "../../helpers/brands.js"
import { withDiagnostics } from "../../helpers/diagnostics.js"
import { docRef } from "../../helpers/huly-sdk.js"
import { assertExists } from "../../../src/utils/assertions.js"
import { listIssuesParams } from "../../helpers/parsed-params.js"

const toFindResult = <T extends Doc>(docs: Array<T>): FindResult<T> => {
  const result = docs as FindResult<T>
  result.total = docs.length
  return result
}

const makeProject = (overrides?: Partial<HulyProject>): HulyProject => {
  const base = {
    _id: "project-1" as Ref<HulyProject>,
    _class: tracker.class.Project,
    space: "space-1" as Ref<Space>,
    identifier: "TEST",
    name: "Test Project",
    sequence: 1,
    defaultIssueStatus: "status-open" as Ref<Status>,
    defaultTimeReportDay: TimeReportDayType.CurrentWorkDay,
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0
  }
  return Object.assign(base, overrides) as HulyProject
}

const makeStatus = (overrides?: Partial<Status>): Status => {
  const result: Status = {
    _id: "status-1" as Ref<Status>,
    _class: "core:class:Status" as Ref<Class<Status>>,
    space: "space-1" as Ref<Space>,
    ofAttribute: "tracker:attribute:IssueStatus" as Ref<Attribute<Status>>,
    name: "Open",
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0,
    ...overrides
  }
  return result
}

interface MockConfig {
  projects?: Array<HulyProject>
  issues?: Array<HulyIssue>
  statuses?: Array<Status>
  captureIssueQuery?: { query?: Record<string, unknown>; options?: Record<string, unknown> }
}

const createTestLayer = (config: MockConfig) => {
  const projects = config.projects ?? []
  const issues = config.issues ?? []
  const statuses = config.statuses ?? []

  const findAllImpl: HulyClientOperations["findAll"] = ((_class: unknown, query: unknown, options: unknown) => {
    if (_class === tracker.class.Issue) {
      if (config.captureIssueQuery) {
        config.captureIssueQuery.query = query as Record<string, unknown>
        config.captureIssueQuery.options = options as Record<string, unknown>
      }
      return Effect.succeed(toFindResult([...issues]))
    }
    if (String(_class) === String(core.class.Status)) {
      const q = query as Record<string, unknown>
      const inQuery = q._id as { $in?: Array<Ref<Status>> } | undefined
      if (inQuery?.$in) {
        const filtered = statuses.filter((s) => assertExists(inQuery.$in).includes(s._id))
        return Effect.succeed(toFindResult(filtered))
      }
      return Effect.succeed(toFindResult(statuses))
    }
    return Effect.succeed(toFindResult([]))
  }) as HulyClientOperations["findAll"]

  const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown, options?: unknown) => {
    if (_class === tracker.class.Project) {
      const identifier = (query as Record<string, unknown>).identifier as string
      const found = projects.find((p) => p.identifier === identifier)
      if (found === undefined) return Effect.succeed(undefined)
      const opts = options as { lookup?: Record<string, unknown> } | undefined
      if (opts?.lookup?.type) {
        return Effect.succeed({
          ...found,
          $lookup: { type: { _id: "project-type-1", statuses: statuses.map((s) => ({ _id: s._id })) } }
        })
      }
      return Effect.succeed(found)
    }
    return Effect.succeed(undefined)
  }) as HulyClientOperations["findOne"]

  return HulyClient.testLayer({ findAll: findAllImpl, findOne: findOneImpl })
}

const expectParseFailure = (result: Result.Result<unknown, Schema.SchemaError>): string => {
  expect(Result.isFailure(result)).toBe(true)
  if (!Result.isFailure(result)) throw new Error("unreachable")
  return result.failure.message
}

const views: ReadonlyArray<ListIssuesInput["view"]> = [undefined, "compact"]
describe.each(views)("listIssues filters view=%s", (view) => {
  const listIssues = (input: ListIssuesInput) =>
    listIssuesOperation(listIssuesParams({ ...input, ...(view === undefined ? {} : { view }) }))
  const project = makeProject({ identifier: "TEST" })
  const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

  describe("state", () => {
    it("preserves omission and rejects explicit undefined", () => {
      const parse = Schema.decodeUnknownResult(ListIssuesParamsSchema)
      const omitted = parse({ project: "TEST" })
      expect(Result.isSuccess(omitted)).toBe(true)
      if (Result.isSuccess(omitted)) expect(Object.hasOwn(omitted.success, "state")).toBe(false)
      expect(expectParseFailure(parse({ project: "TEST", state: undefined }))).toContain("state")
    })

    it.each(["open", "closed", "all"])("rejects %s with either status selector", (state) => {
      for (const selector of [{ status: "Open" }, { statusCategory: "Active" }]) {
        const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({ project: "TEST", state, ...selector })
        expect(expectParseFailure(result)).toContain("open, closed, all")
      }
    })

    it("rejects an unknown state with valid alternatives", () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({ project: "TEST", state: "pending" })
      const message = expectParseFailure(result)
      for (const value of ["open", "closed", "all"]) expect(message).toContain(value)
    })

    for (const state of ["open", "closed"] as const) {
      it.effect(`compiles ${state} from localized project statuses into one pre-limit union`, () =>
        Effect.gen(function* () {
          const workflow = [
            makeStatus({ name: "À planifier", category: task.statusCategory.UnStarted }),
            makeStatus({ name: "Prêt", category: task.statusCategory.ToDo }),
            makeStatus({ name: "En cours", category: task.statusCategory.Active }),
            makeStatus({ name: "En revue", category: task.statusCategory.Active }),
            makeStatus({ name: "Terminé", category: task.statusCategory.Won }),
            makeStatus({ name: "Annulé", category: task.statusCategory.Lost })
          ].map((status, index) => ({ ...status, _id: docRef<Status>(status._id + index) }))
          const capture: MockConfig["captureIssueQuery"] = {}
          yield* listIssues({
            project: projectIdentifier("TEST"),
            state,
            limit: 2,
            titleSearch: "work",
            hasAssignee: true
          }).pipe(
            Effect.provide(createTestLayer({ projects: [project], statuses: workflow, captureIssueQuery: capture })),
            withDiagnostics
          )
          expect(capture.query?.status).toEqual({
            $in: workflow.slice(state === "open" ? 0 : 4, state === "open" ? 4 : 6).map((status) => status._id)
          })
          expect(capture.query?.title).toEqual({ $like: "%work%" })
          expect(capture.query?.assignee).toEqual({ $ne: null })
          expect(capture.options?.limit).toBe(2)
          expect(capture.options?.sort).toEqual({ modifiedOn: -1 })
        })
      )

      it.effect(`${state} fails with typed invalid data when metadata is incomplete`, () =>
        Effect.gen(function* () {
          for (const status of [
            makeStatus(),
            makeStatus({ category: docRef<StatusCategory>("task:statusCategory:Custom") })
          ]) {
            const error = yield* listIssues({ project: projectIdentifier("TEST"), state }).pipe(
              Effect.provide(createTestLayer({ projects: [project], statuses: [status] })),
              withDiagnostics,
              Effect.flip
            )
            expect(error._tag).toBe("HulyDataInvalidError")
          }
        })
      )

      it.effect(`${state} returns empty without reading issues when no status matches`, () =>
        Effect.gen(function* () {
          const capture: MockConfig["captureIssueQuery"] = {}
          const result = yield* listIssues({ project: projectIdentifier("TEST"), state }).pipe(
            Effect.provide(createTestLayer({ projects: [project], statuses: [], captureIssueQuery: capture })),
            withDiagnostics
          )
          expect(result).toEqual([])
          expect(capture.query).toBeUndefined()
        })
      )
    }

    it.effect("all bypasses category metadata and preserves the unfiltered query", () =>
      Effect.gen(function* () {
        const capture: MockConfig["captureIssueQuery"] = {}
        yield* listIssues({ project: projectIdentifier("TEST"), state: "all" }).pipe(
          Effect.provide(createTestLayer({ projects: [project], statuses, captureIssueQuery: capture })),
          withDiagnostics
        )
        expect(capture.query?.status).toBeUndefined()
        expect(capture.options?.limit).toBe(50)
      })
    )
  })

  describe("titleRegex", () => {
    it.effect("builds $regex query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), titleRegex: "BUG%" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.title).toEqual({ $regex: "BUG%" })
      })
    )

    it.effect("ignores empty titleRegex", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), titleRegex: "  " }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.title).toBeUndefined()
      })
    )
  })

  describe("hasAssignee", () => {
    it.effect("true builds $ne: null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasAssignee: true }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.assignee).toEqual({ $ne: null })
      })
    )

    it.effect("false builds null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasAssignee: false }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.assignee).toBeNull()
      })
    )
  })

  describe("hasDueDate", () => {
    it.effect("true builds $ne: null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasDueDate: true }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.dueDate).toEqual({ $ne: null })
      })
    )

    it.effect("false builds null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasDueDate: false }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.dueDate).toBeNull()
      })
    )
  })

  describe("hasMilestone", () => {
    it.effect("true builds $ne: null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasMilestone: true }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.milestone).toEqual({ $ne: null })
      })
    )

    it.effect("false builds null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasMilestone: false }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.milestone).toBeNull()
      })
    )
  })

  describe("hasComponent", () => {
    it.effect("true builds $ne: null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasComponent: true }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.component).toEqual({ $ne: null })
      })
    )

    it.effect("false builds null query", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), hasComponent: false }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.component).toBeNull()
      })
    )
  })

  describe("isTopLevel", () => {
    it.effect("true filters by the Huly NoParent sentinel", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), isTopLevel: true }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.attachedTo).toBe(tracker.ids.NoParent)
        expect(captureQuery.query?.attachedToClass).toBeUndefined()
      })
    )

    it.effect("false does not set a parent filter", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), isTopLevel: false }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.attachedToClass).toBeUndefined()
      })
    )

    it.effect("undefined does not set attachedToClass", () =>
      Effect.gen(function* () {
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayer({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST") }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureQuery.query?.attachedToClass).toBeUndefined()
      })
    )
  })

  describe("mutual exclusion", () => {
    it("rejects titleSearch + titleRegex", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        titleSearch: "bug",
        titleRegex: "BUG%"
      })

      const msg = expectParseFailure(result)
      expect(msg).toContain("titleSearch")
      expect(msg).toContain("titleRegex")
    })

    it("rejects assignee + hasAssignee", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        assignee: "test@test.com",
        hasAssignee: true
      })

      const msg = expectParseFailure(result)
      expect(msg).toContain("assignee")
      expect(msg).toContain("hasAssignee")
    })

    it("rejects component + hasComponent", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        component: "frontend",
        hasComponent: true
      })

      const msg = expectParseFailure(result)
      expect(msg).toContain("component")
      expect(msg).toContain("hasComponent")
    })

    it("rejects milestone + hasMilestone", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        milestone: "Sprint 1",
        hasMilestone: true
      })

      const msg = expectParseFailure(result)
      expect(msg).toContain("milestone")
      expect(msg).toContain("hasMilestone")
    })

    it("rejects parentIssue + isTopLevel: true", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        parentIssue: "TEST-1",
        isTopLevel: true
      })

      const msg = expectParseFailure(result)
      expect(msg).toContain("parentIssue")
      expect(msg).toContain("isTopLevel")
    })

    it("allows parentIssue + isTopLevel: false", async () => {
      const result = Schema.decodeUnknownResult(ListIssuesParamsSchema)({
        project: "TEST",
        parentIssue: "TEST-1",
        isTopLevel: false
      })

      expect(Result.isSuccess(result)).toBe(true)
    })
  })
})
