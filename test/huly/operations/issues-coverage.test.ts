import { IssueSummaryArraySchema } from "../../../src/domain/schemas/issues-results.js"
import { describe, it } from "@effect/vitest"
import { AvatarType, type Channel, type Person } from "@hcengineering/contact"
import type {
  Attribute,
  Class,
  Doc,
  FindResult,
  MarkupBlobRef,
  PersonId,
  Ref,
  Space,
  Status
} from "@hcengineering/core"
import type { ProjectType, TaskType } from "@hcengineering/task"
import type {
  Component as HulyComponent,
  Issue as HulyIssue,
  IssueParentInfo,
  IssueStatus,
  Project as HulyProject
} from "@hcengineering/tracker"
import { IssuePriority, TimeReportDayType } from "@hcengineering/tracker"
import { Effect, Schema } from "effect"
import { expect } from "vitest"
import type { ListIssuesInput } from "../../../src/domain/schemas/issues.js"
import type { StatusName } from "../../../src/domain/schemas/shared.js"
import { Timestamp } from "../../../src/domain/schemas/shared.js"
import { HulyClient, type HulyClientOperations } from "../../../src/huly/client.js"
import type { ScheduledIssue } from "../../../src/huly/types/tracker.js"
import { Diagnostics, makeDiagnosticsScope } from "../../../src/huly/diagnostics.js"
import { HulyConnectionError, type InvalidStatusError, type PersonNotFoundError } from "../../../src/huly/errors.js"
import { contact, core, task, tracker } from "../../../src/huly/huly-plugins.js"
import { findStatusDocs, StatusMetadataSchema } from "../../../src/huly/operations/issues-shared.js"
import {
  createIssue,
  getIssue,
  listIssues as listIssuesOperation,
  updateIssue
} from "../../../src/huly/operations/issues.js"
import { assertAt, assertExists } from "../../../src/utils/assertions.js"
import { componentIdentifier, email, issueIdentifier, projectIdentifier, statusName } from "../../helpers/brands.js"
import { docRef } from "../../helpers/huly-sdk.js"
import { withDiagnostics } from "../../helpers/diagnostics.js"
import { listIssuesParams } from "../../helpers/parsed-params.js"

const listIssues = (input: ListIssuesInput) =>
  listIssuesOperation(listIssuesParams(input)).pipe(Effect.flatMap(Schema.decodeUnknownEffect(IssueSummaryArraySchema)))
const parseStatusMetadata = Schema.decodeUnknownEffect(StatusMetadataSchema)
const encodeStatusMetadata = Schema.encodeEffect(StatusMetadataSchema)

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
    description: "",
    private: false,
    members: [],
    archived: false,
    sequence: 1,
    type: "project-type-1" as Ref<ProjectType>,
    defaultIssueStatus: "status-open" as Ref<IssueStatus>,
    defaultTimeReportDay: TimeReportDayType.CurrentWorkDay,
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0,
    ...overrides
  }
  return base as HulyProject
}

const makeIssue = (overrides?: Partial<ScheduledIssue>): ScheduledIssue => ({
  _id: "issue-1" as Ref<HulyIssue>,
  _class: tracker.class.Issue,
  space: "project-1" as Ref<HulyProject>,
  identifier: "TEST-1",
  title: "Test Issue",
  description: null,
  status: "status-open" as Ref<IssueStatus>,
  priority: IssuePriority.Medium,
  assignee: null,
  kind: "task-type-1" as Ref<TaskType>,
  number: 1,
  dueDate: null,
  rank: "0|aaa",
  attachedTo: "no-parent" as Ref<HulyIssue>,
  attachedToClass: tracker.class.Issue,
  collection: "subIssues",
  component: null,
  subIssues: 0,
  parents: [],
  estimation: 0,
  remainingTime: 0,
  reportedTime: 0,
  reports: 0,
  childInfo: [],
  modifiedBy: "user-1" as PersonId,
  modifiedOn: 0,
  createdBy: "user-1" as PersonId,
  createdOn: 0,
  ...overrides
})

const makeStatus = (overrides?: Partial<Status>): Status => ({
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
})

const makePerson = (overrides?: Partial<Person>): Person => ({
  _id: "person-1" as Ref<Person>,
  _class: contact.class.Person,
  space: "space-1" as Ref<Space>,
  name: "John Doe",
  avatarType: AvatarType.COLOR,
  modifiedBy: "user-1" as PersonId,
  modifiedOn: 0,
  createdBy: "user-1" as PersonId,
  createdOn: 0,
  ...overrides
})

const makeChannel = (overrides?: Partial<Channel>): Channel => ({
  _id: "channel-1" as Ref<Channel>,
  _class: contact.class.Channel,
  space: "space-1" as Ref<Space>,
  attachedTo: "person-1" as Ref<Doc>,
  attachedToClass: contact.class.Person,
  collection: "channels",
  provider: contact.channelProvider.Email,
  value: "john@example.com",
  modifiedBy: "user-1" as PersonId,
  modifiedOn: 0,
  createdBy: "user-1" as PersonId,
  createdOn: 0,
  ...overrides
})

const makeComponent = (overrides?: Partial<HulyComponent>): HulyComponent => ({
  _id: "comp-1" as Ref<HulyComponent>,
  _class: tracker.class.Component,
  space: "project-1" as Ref<HulyProject>,
  label: "Frontend",
  description: "",
  lead: null,
  comments: 0,
  modifiedBy: "user-1" as PersonId,
  modifiedOn: 0,
  createdBy: "user-1" as PersonId,
  createdOn: 0,
  ...overrides
})

interface MockConfig {
  projects?: Array<HulyProject>
  issues?: Array<HulyIssue>
  statuses?: Array<Status>
  persons?: Array<Person>
  channels?: Array<Channel>
  components?: Array<HulyComponent>
  captureIssueQuery?: { query?: Record<string, unknown>; options?: Record<string, unknown> }
  markupContent?: Record<string, string>
  captureUpdateDoc?: { operations?: Record<string, unknown> }
  captureAddCollection?: { attributes?: Record<string, unknown>; id?: string; class?: unknown }
  captureUploadMarkup?: { markup?: string; format?: string }
  captureUpdateMarkup?: { markup?: string; format?: string }
  updateDocResult?: { object?: { sequence?: number } }
}

const createTestLayerWithMocks = (config: MockConfig) => {
  const projects = config.projects ?? []
  const issues = config.issues ?? []
  const statuses = config.statuses ?? []
  const persons = config.persons ?? []
  const channels = config.channels ?? []
  const components = config.components ?? []

  const findAllImpl: HulyClientOperations["findAll"] = ((_class: unknown, query: unknown, options: unknown) => {
    if (_class === tracker.class.Issue) {
      if (config.captureIssueQuery) {
        config.captureIssueQuery.query = query as Record<string, unknown>
        config.captureIssueQuery.options = options as Record<string, unknown>
      }
      const opts = options as { sort?: Record<string, number>; lookup?: Record<string, unknown> } | undefined
      let result = [...issues]
      if (opts?.sort?.modifiedOn !== undefined) {
        const direction = opts.sort.modifiedOn
        result = result.sort((a, b) => direction * (a.modifiedOn - b.modifiedOn))
      }
      if (opts?.lookup?.assignee) {
        result = result.map((issue) => {
          const assigneePerson = issue.assignee
            ? persons.find((p) => String(p._id) === String(issue.assignee))
            : undefined
          return { ...issue, $lookup: { assignee: assigneePerson } }
        })
      }
      return Effect.succeed(toFindResult(result))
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
    if (_class === contact.class.Channel) {
      const value = (query as Record<string, unknown>).value as string
      const filtered = channels.filter((c) => c.value === value)
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === contact.class.Person) {
      return Effect.succeed(toFindResult(persons))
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
        const projectWithLookup = {
          ...found,
          $lookup: { type: { _id: "project-type-1", statuses: statuses.map((s) => ({ _id: s._id })) } }
        }
        return Effect.succeed(projectWithLookup)
      }
      return Effect.succeed(found)
    }
    if (_class === tracker.class.Issue) {
      const q = query as Record<string, unknown>
      const found = issues.find(
        (i) =>
          (q.identifier && i.identifier === q.identifier) ||
          (q.number && i.number === q.number) ||
          (q.space && i.space === q.space && !q.identifier && !q.number)
      )
      return Effect.succeed(found)
    }
    if (_class === tracker.class.Component) {
      const q = query as Record<string, unknown>
      const found = components.find((c) => (q._id && c._id === q._id) || (q.label && c.label === q.label))
      return Effect.succeed(found)
    }
    if (_class === contact.class.Channel) {
      const q = query as Record<string, unknown>
      const value = q.value as string | { $like: string } | undefined
      if (typeof value === "string") {
        const found = channels.find((c) => c.value === value && (q.provider === undefined || c.provider === q.provider))
        return Effect.succeed(found)
      }
      if (value && typeof value === "object" && "$like" in value) {
        const pattern = value.$like.replace(/%/g, "")
        const found = channels.find(
          (c) => c.value.includes(pattern) && (q.provider === undefined || c.provider === q.provider)
        )
        return Effect.succeed(found)
      }
      return Effect.succeed(undefined)
    }
    if (_class === contact.class.Person) {
      const q = query as Record<string, unknown>
      if (q._id) {
        const found = persons.find((p) => p._id === q._id)
        return Effect.succeed(found)
      }
      if (q.name) {
        if (typeof q.name === "string") {
          const found = persons.find((p) => p.name === q.name)
          return Effect.succeed(found)
        }
        if (typeof q.name === "object" && "$like" in (q.name as Record<string, unknown>)) {
          const pattern = assertExists((q.name as { readonly $like?: string }).$like).replace(/%/g, "")
          const found = persons.find((p) => p.name.includes(pattern))
          return Effect.succeed(found)
        }
      }
      return Effect.succeed(undefined)
    }
    return Effect.succeed(undefined)
  }) as HulyClientOperations["findOne"]

  const fetchMarkupImpl: HulyClientOperations["fetchMarkup"] = ((
    _objectClass: unknown,
    _objectId: unknown,
    _objectAttr: unknown,
    id: unknown
  ) => {
    const content = (config.markupContent ?? {})[id as string] ?? ""
    return Effect.succeed(content)
  }) as HulyClientOperations["fetchMarkup"]

  const updateDocImpl: HulyClientOperations["updateDoc"] = ((
    _class: unknown,
    _space: unknown,
    _objectId: unknown,
    operations: unknown
  ) => {
    if (config.captureUpdateDoc) {
      config.captureUpdateDoc.operations = operations as Record<string, unknown>
    }
    const project = assertAt(projects, 0)
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- project may be undefined from array access
    const sequence = config.updateDocResult?.object?.sequence ?? (project ? project.sequence + 1 : 1)
    return Effect.succeed({ object: { sequence } } as never)
  }) as HulyClientOperations["updateDoc"]

  const addCollectionImpl: HulyClientOperations["addCollection"] = ((
    _class: unknown,
    _space: unknown,
    _attachedTo: unknown,
    _attachedToClass: unknown,
    _collection: unknown,
    attributes: unknown,
    id?: unknown
  ) => {
    if (config.captureAddCollection) {
      config.captureAddCollection.class = _class
      config.captureAddCollection.attributes = attributes as Record<string, unknown>
      config.captureAddCollection.id = id as string
    }
    return Effect.succeed((id ?? "new-issue-id") as Ref<Doc>)
  }) as HulyClientOperations["addCollection"]

  // eslint-disable-next-line no-restricted-syntax -- mock function signature doesn't overlap with typed signature
  const uploadMarkupImpl: HulyClientOperations["uploadMarkup"] = ((
    _objectClass: unknown,
    _objectId: unknown,
    _objectAttr: unknown,
    markup: unknown,
    format: unknown
  ) => {
    if (config.captureUploadMarkup) {
      config.captureUploadMarkup.markup = markup as string
      config.captureUploadMarkup.format = format as string
    }
    return Effect.succeed("markup-ref-123")
  }) as unknown as HulyClientOperations["uploadMarkup"]

  const updateMarkupImpl: HulyClientOperations["updateMarkup"] = ((
    _objectClass: unknown,
    _objectId: unknown,
    _objectAttr: unknown,
    markup: unknown,
    format: unknown
  ) => {
    if (config.captureUpdateMarkup) {
      config.captureUpdateMarkup.markup = markup as string
      config.captureUpdateMarkup.format = format as string
    }
    return Effect.succeed(undefined)
  }) as HulyClientOperations["updateMarkup"]

  const removeDocImpl: HulyClientOperations["removeDoc"] = (() => {
    return Effect.succeed({})
  }) as HulyClientOperations["removeDoc"]

  return HulyClient.testLayer({
    findAll: findAllImpl,
    findOne: findOneImpl,
    fetchMarkup: fetchMarkupImpl,
    updateDoc: updateDocImpl,
    addCollection: addCollectionImpl,
    uploadMarkup: uploadMarkupImpl,
    updateMarkup: updateMarkupImpl,
    removeDoc: removeDocImpl
  })
}

describe("Issues Coverage - resolveStatusName", () => {
  it.effect("round-trips minimal status metadata through its boundary schema", () =>
    Effect.gen(function* () {
      const parsedWithCategory = yield* parseStatusMetadata({
        _id: "status-active",
        name: "Active",
        category: task.statusCategory.Active
      })
      const parsedWithoutCategory = yield* parseStatusMetadata({ _id: "status-todo", name: "Todo" })
      const withCategory = yield* encodeStatusMetadata(parsedWithCategory)
      const withoutCategory = yield* encodeStatusMetadata(parsedWithoutCategory)
      const brandedName: StatusName = parsedWithCategory.name

      expect(withCategory).toEqual({ _id: "status-active", name: "Active", category: task.statusCategory.Active })
      expect(brandedName).toBe("Active")
      expect(withoutCategory).toEqual({ _id: "status-todo", name: "Todo" })
    })
  )

  it.effect("warns when authoritative status categories lose semantic fidelity", () =>
    Effect.gen(function* () {
      const diagnostics = yield* makeDiagnosticsScope
      const statusRows = [
        { _id: "status-missing-category", name: "Missing" },
        { _id: "status-empty-category", name: "Empty", category: "" },
        { _id: "status-custom-category", name: "Custom", category: "task:statusCategory:Custom" }
      ]
      const testLayer = HulyClient.testLayer({
        findAllInModel: () => Effect.succeed(toFindResult(statusRows as Array<never>))
      })

      const result = yield* Effect.gen(function* () {
        const client = yield* HulyClient
        return yield* findStatusDocs(
          client,
          statusRows.map((status) => status._id as Ref<Status>)
        )
      }).pipe(Effect.provide(testLayer), Effect.provideService(Diagnostics, diagnostics.service))
      const warnings = yield* diagnostics.drainWarnings

      expect(result.map((status) => status.category)).toEqual([undefined, "", "task:statusCategory:Custom"])
      expect(warnings).toHaveLength(1)
      expect(assertAt(warnings, 0).message).toContain("3 authoritative workflow status")
      expect(assertAt(warnings, 0).message).toContain("missing: 1")
      expect(assertAt(warnings, 0).message).toContain("empty: 1")
      expect(assertAt(warnings, 0).message).toContain("unrecognized: 1")
    })
  )

  it.effect("does not warn for complete authoritative statuses with recognized categories", () =>
    Effect.gen(function* () {
      const diagnostics = yield* makeDiagnosticsScope
      const testLayer = HulyClient.testLayer({
        findAllInModel: () =>
          Effect.succeed(
            toFindResult([
              { _id: "status-active", name: "Active", category: task.statusCategory.Active }
            ] as Array<never>)
          )
      })

      yield* Effect.gen(function* () {
        const client = yield* HulyClient
        return yield* findStatusDocs(client, ["status-active" as Ref<Status>])
      }).pipe(Effect.provide(testLayer), Effect.provideService(Diagnostics, diagnostics.service))

      expect(yield* diagnostics.drainWarnings).toEqual([])
    })
  )

  it.effect("reports model connection failure when neither metadata source resolves a status", () =>
    Effect.gen(function* () {
      const testLayer = HulyClient.testLayer({
        findAllInModel: () => Effect.fail(new HulyConnectionError({ message: "model offline" })),
        findAll: () => Effect.succeed(toFindResult([]))
      })

      const result = yield* Effect.gen(function* () {
        const client = yield* HulyClient
        return yield* findStatusDocs(client, ["status-missing" as Ref<Status>])
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result).toEqual([])
    })
  )

  it.effect("returns Unknown for unresolvable status ID", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const openStatus = makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })
      const issue = makeIssue({ identifier: "TEST-1", status: "status-unknown" as Ref<Status> })

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses: [openStatus] })

      const results = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(results).toHaveLength(1)
      expect(results[0]?.status).toBe("Unknown")
    })
  )
})

describe("Issues Coverage - listIssues status filters", () => {
  it.effect("active statusCategory includes only active statuses", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active }),
        makeStatus({ _id: "status-done" as Ref<Status>, name: "Done", category: task.statusCategory.Won }),
        makeStatus({ _id: "status-canceled" as Ref<Status>, name: "Canceled", category: task.statusCategory.Lost })
      ]
      const issues = [makeIssue({ identifier: "TEST-1", status: "status-open" as Ref<Status> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Active" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.status).toEqual({ $in: ["status-open"] })
    })
  )

  it.effect("todo statusCategory includes only todo statuses", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.ToDo })
      ]
      const issues = [makeIssue({ identifier: "TEST-1", status: "status-open" as Ref<Status> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "ToDo" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.status).toEqual({ $in: ["status-open"] })
    })
  )

  it.effect("statusCategory fails when status category metadata is unavailable", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [makeIssue()], statuses })

      const error = yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Active" }).pipe(
        Effect.provide(testLayer),
        Effect.flip,
        withDiagnostics
      )

      expect(error._tag).toBe("HulyDataInvalidError")
    })
  )

  it.effect("done statusCategory includes only done statuses", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active }),
        makeStatus({ _id: "status-done" as Ref<Status>, name: "Done", category: task.statusCategory.Won })
      ]
      const issues = [makeIssue({ identifier: "TEST-1", status: "status-done" as Ref<Status> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Won" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.status).toEqual({ $in: ["status-done"] })
    })
  )

  it.effect("done statusCategory returns empty when no done statuses exist", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active })
      ]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [makeIssue()], statuses })

      const result = yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Won" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(result).toEqual([])
    })
  )

  it.effect("canceled statusCategory includes only canceled statuses", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active }),
        makeStatus({ _id: "status-canceled" as Ref<Status>, name: "Canceled", category: task.statusCategory.Lost })
      ]
      const issues = [makeIssue({ identifier: "TEST-1", status: "status-canceled" as Ref<Status> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Lost" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.status).toEqual({ $in: ["status-canceled"] })
    })
  )

  it.effect("canceled statusCategory returns empty when no canceled statuses exist", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active })
      ]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [makeIssue()], statuses })

      const result = yield* listIssues({ project: projectIdentifier("TEST"), statusCategory: "Lost" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(result).toEqual([])
    })
  )

  it.effect("custom status name resolves via resolveStatusByName", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [
        makeStatus({ _id: "status-review" as Ref<Status>, name: "In Review" }),
        makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })
      ]
      const issues = [makeIssue({ identifier: "TEST-1", status: "status-review" as Ref<Status> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), status: statusName("In Review") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.status).toBe("status-review")
    })
  )

  it.effect("custom status name fails with InvalidStatusError when not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

      const error = yield* Effect.flip(
        listIssues({ project: projectIdentifier("TEST"), status: statusName("Nonexistent Status") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )
      )

      expect(error._tag).toBe("InvalidStatusError")
      expect((error as InvalidStatusError).status).toBe("Nonexistent Status")
    })
  )
})

describe("Issues Coverage - listIssues assignee filter", () => {
  it.effect("returns empty when assignee not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [makeIssue()],
        statuses,
        persons: [],
        channels: []
      })

      const result = yield* listIssues({
        project: projectIdentifier("TEST"),
        assignee: email("nobody@example.com")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result).toEqual([])
    })
  )

  it.effect("sets assignee query when person found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })
      const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "john@example.com" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const issues = [makeIssue({ assignee: "person-1" as Ref<Person> })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues,
        statuses,
        persons: [person],
        channels: [channel],
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), assignee: email("john@example.com") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.assignee).toBe("person-1")
    })
  )
})

describe("Issues Coverage - listIssues titleSearch", () => {
  it.effect("sets $like query for titleSearch", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), titleSearch: "bug fix" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.title).toEqual({ $like: "%bug fix%" })
    })
  )

  it.effect("skips titleSearch when empty or whitespace-only", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), titleSearch: "   " }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.title).toBeUndefined()
    })
  )
})

describe("Issues Coverage - listIssues parent and summary branches", () => {
  it.effect("sets attachedTo when filtering by parentIssue", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const parent = makeIssue({ _id: "parent-issue" as Ref<HulyIssue>, identifier: "TEST-99", number: 99 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [parent],
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), parentIssue: issueIdentifier("TEST-99") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.attachedTo).toBe("parent-issue")
    })
  )

  it.effect("returns parentIssue and subIssues when present in listed issues", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const parentInfo: IssueParentInfo = {
        identifier: "TEST-1",
        parentId: "parent-1" as Ref<HulyIssue>,
        parentTitle: "Parent",
        space: "project-1" as Ref<Space>
      }
      const issue = makeIssue({
        identifier: "TEST-2",
        attachedTo: parentInfo.parentId,
        parents: [parentInfo],
        subIssues: 3
      })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(assertAt(result, 0).parentIssue).toBe("TEST-1")
      expect(assertAt(result, 0).subIssues).toBe(3)
    })
  )

  it.effect("omits malformed status metadata and uses a stable ref-derived status name", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue()
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(assertAt(result, 0).status).toBe("status-open")
    })
  )
})

describe("Issues Coverage - listIssues descriptionSearch", () => {
  it.effect("sets $search query for descriptionSearch", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), descriptionSearch: "error handling" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.$search).toBe("error handling")
    })
  )

  it.effect("skips descriptionSearch when empty or whitespace-only", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), descriptionSearch: "  " }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.$search).toBeUndefined()
    })
  )
})

describe("Issues Coverage - listIssues component filter", () => {
  it.effect("filters by component when found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const comp = makeComponent({ _id: "comp-1" as Ref<HulyComponent>, label: "Frontend" })
      const captureQuery: MockConfig["captureIssueQuery"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        components: [comp],
        captureIssueQuery: captureQuery
      })

      yield* listIssues({ project: projectIdentifier("TEST"), component: componentIdentifier("Frontend") }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureQuery.query?.component).toBe("comp-1")
    })
  )

  it.effect("returns empty when component not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [makeIssue()],
        statuses,
        components: []
      })

      const result = yield* listIssues({
        project: projectIdentifier("TEST"),
        component: componentIdentifier("NonexistentComponent")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result).toEqual([])
    })
  )
})

describe("Issues Coverage - extractUpdatedSequence", () => {
  it.effect("uses TxIncResult decoded sequence when updateDoc returns proper shape", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 5 })

      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        captureAddCollection,
        updateDocResult: { object: { sequence: 42 } }
      })

      const result = yield* createIssue({ project: projectIdentifier("TEST"), title: "Sequence Test" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(result.identifier).toBe("TEST-42")
    })
  )

  it.effect("fails before creating an issue when updateDoc does not return the incremented sequence", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 10 })
      let addCollectionCalled = false

      const findAllImpl: HulyClientOperations["findAll"] = ((_class: unknown) => {
        if (String(_class) === String(core.class.Status)) {
          return Effect.succeed(toFindResult([]))
        }
        return Effect.succeed(toFindResult([]))
      }) as HulyClientOperations["findAll"]

      const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, _query: unknown, options?: unknown) => {
        if (_class === tracker.class.Project) {
          const opts = options as { lookup?: Record<string, unknown> } | undefined
          if (opts?.lookup?.type) {
            return Effect.succeed({ ...project, $lookup: { type: { _id: "pt-1", statuses: [] } } })
          }
          return Effect.succeed(project)
        }
        return Effect.succeed(undefined)
      }) as HulyClientOperations["findOne"]

      const updateDocImpl: HulyClientOperations["updateDoc"] = (() =>
        Effect.succeed({ notAnObject: true } as never)) as HulyClientOperations["updateDoc"]

      const addCollectionImpl: HulyClientOperations["addCollection"] = ((
        _class: unknown,
        _space: unknown,
        _attachedTo: unknown,
        _attachedToClass: unknown,
        _collection: unknown,
        _attributes: unknown,
        id?: unknown
      ) => {
        addCollectionCalled = true
        return Effect.succeed((id ?? "new-issue-id") as Ref<Doc>)
      }) as HulyClientOperations["addCollection"]

      const uploadMarkupImpl: HulyClientOperations["uploadMarkup"] = (() =>
        Effect.succeed("markup-ref" as never)) as HulyClientOperations["uploadMarkup"]

      const testLayer = HulyClient.testLayer({
        findAll: findAllImpl,
        findOne: findOneImpl,
        updateDoc: updateDocImpl,
        addCollection: addCollectionImpl,
        uploadMarkup: uploadMarkupImpl
      })

      const error = yield* Effect.flip(
        createIssue({ project: projectIdentifier("TEST"), title: "Missing Sequence" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )
      )

      expect(error.message).toContain("did not return the updated sequence")
      expect(addCollectionCalled).toBe(false)
    })
  )
})

describe("Issues Coverage - resolveAssignee", () => {
  it.effect("fails with PersonNotFoundError when person not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        persons: [],
        channels: [],
        updateDocResult: { object: { sequence: 2 } }
      })

      const error = yield* Effect.flip(
        createIssue({
          project: projectIdentifier("TEST"),
          title: "Assignee Test",
          assignee: email("ghost@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)
      )

      expect(error._tag).toBe("PersonNotFoundError")
      expect((error as PersonNotFoundError).identifier).toBe("ghost@example.com")
    })
  )

  it.effect("resolves person successfully when found by email", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Jane" })
      const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "jane@example.com" })

      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        persons: [person],
        channels: [channel],
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({
        project: projectIdentifier("TEST"),
        title: "With Assignee",
        assignee: email("jane@example.com")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureAddCollection.attributes?.assignee).toBe("person-1")
    })
  )
})

describe("Issues Coverage - resolveStatusByName", () => {
  it.effect("resolves status by case-insensitive name match", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const statuses = [makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })]
      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({
        project: projectIdentifier("TEST"),
        title: "Status Test",
        status: statusName("in progress")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureAddCollection.attributes?.status).toBe("status-progress")
    })
  )

  it.effect("fails with InvalidStatusError when status name not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses,
        updateDocResult: { object: { sequence: 2 } }
      })

      const error = yield* Effect.flip(
        createIssue({
          project: projectIdentifier("TEST"),
          title: "Bad Status",
          status: statusName("Nonexistent")
        }).pipe(Effect.provide(testLayer), withDiagnostics)
      )

      expect(error._tag).toBe("InvalidStatusError")
      expect((error as InvalidStatusError).status).toBe("Nonexistent")
      expect((error as InvalidStatusError).project).toBe("TEST")
    })
  )
})

describe("Issues Coverage - createIssue full flow", () => {
  it.effect("creates issue with all optional params: priority, status, assignee, description", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 5 })
      const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Dev" })
      const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "dev@example.com" })
      const statuses = [makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })]

      const captureAddCollection: MockConfig["captureAddCollection"] = {}
      const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [makeIssue({ rank: "0|zzz" })],
        statuses,
        persons: [person],
        channels: [channel],
        captureAddCollection,
        captureUploadMarkup,
        updateDocResult: { object: { sequence: 6 } }
      })

      const result = yield* createIssue({
        project: projectIdentifier("TEST"),
        title: "Full Issue",
        description: "# Details",
        priority: "urgent",
        status: statusName("In Progress"),
        assignee: email("dev@example.com")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.identifier).toBe("TEST-6")
      expect(captureAddCollection.attributes?.title).toBe("Full Issue")
      expect(captureAddCollection.attributes?.priority).toBe(IssuePriority.Urgent)
      expect(captureAddCollection.attributes?.status).toBe("status-progress")
      expect(captureAddCollection.attributes?.assignee).toBe("person-1")
      expect(captureAddCollection.attributes?.description).toBe("markup-ref-123")
      expect(captureUploadMarkup.format).toBe("markup")
      expect(captureUploadMarkup.markup).not.toBe("# Details")
    })
  )

  it.effect("skips status lookup when status not provided (uses findProject instead)", () =>
    Effect.gen(function* () {
      const project = makeProject({
        identifier: "TEST",
        sequence: 1,
        defaultIssueStatus: "status-default" as Ref<Status>
      })

      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({ project: projectIdentifier("TEST"), title: "Default Status" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureAddCollection.attributes?.status).toBe("status-default")
    })
  )
})

describe("Issues Coverage - updateIssue branches", () => {
  it.effect("updates priority", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        priority: "low"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.priority).toBe(IssuePriority.Low)
    })
  )

  it.effect("updates dueDate", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        dueDate: Timestamp.make(1800000000000)
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.dueDate).toBe(1800000000000)
    })
  )

  it.effect("updates startDate", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        startDate: Timestamp.make(1700000000000)
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.startDate).toBe(1700000000000)
    })
  )

  it.effect("unschedules an issue when startDate is null", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        startDate: null
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.startDate).toBeNull()
    })
  )

  it.effect("leaves an existing startDate untouched when the update omits it", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, startDate: Timestamp.make(1700000000000) })
      const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        title: "Renamed"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations).not.toHaveProperty("startDate")
    })
  )

  it.effect("clears estimation with null", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, estimation: 5 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        estimation: null
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.estimation).toBe(0)
    })
  )

  it.effect("updates status", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-done" as Ref<Status>, name: "Done" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        status: statusName("Done")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.status).toBe("status-done")
    })
  )

  it.effect("updates assignee by email", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const person = makePerson({ _id: "person-1" as Ref<Person> })
      const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "dev@example.com" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [issue],
        statuses,
        persons: [person],
        channels: [channel],
        captureUpdateDoc
      })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        assignee: email("dev@example.com")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.assignee).toBe("person-1")
    })
  )

  it.effect("unassigns with null assignee", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, assignee: "person-1" as Ref<Person> })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        assignee: null
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.assignee).toBeNull()
    })
  )

  it.effect("clears description with empty string", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, description: "old-ref" as MarkupBlobRef })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        description: ""
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureUpdateDoc.operations?.description).toBeNull()
    })
  )

  it.effect("updates description in place when issue already has one", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, description: "existing-markup" as MarkupBlobRef })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}
      const captureUpdateMarkup: MockConfig["captureUpdateMarkup"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [issue],
        statuses,
        captureUpdateDoc,
        captureUpdateMarkup
      })

      const result = yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        description: "# Updated"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.updated).toBe(true)
      expect(captureUpdateMarkup.format).toBe("markup")
      expect(captureUpdateMarkup.markup).not.toBe("# Updated")
      expect(captureUpdateDoc.operations?.description).toBeUndefined()
    })
  )

  it.effect("uploads new description when issue has no existing one", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, description: null })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}
      const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [issue],
        statuses,
        captureUpdateDoc,
        captureUploadMarkup
      })

      const result = yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        description: "# New Desc"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.updated).toBe(true)
      expect(captureUploadMarkup.format).toBe("markup")
      expect(captureUploadMarkup.markup).not.toBe("# New Desc")
      expect(captureUpdateDoc.operations?.description).toBe("markup-ref-123")
    })
  )

  it.effect("fails when no changes provided", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const error = yield* Effect.flip(
        updateIssue({ project: projectIdentifier("TEST"), identifier: issueIdentifier("TEST-1") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )
      )

      expect(error._tag).toBe("NoUpdateFieldsError")
    })
  )

  it.effect("returns updated=true when only description updated in place (no updateDoc call)", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, description: "existing-ref" as MarkupBlobRef })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateMarkup: MockConfig["captureUpdateMarkup"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [issue],
        statuses,
        captureUpdateMarkup
      })

      const result = yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        description: "# Only desc changed"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.updated).toBe(true)
      expect(captureUpdateMarkup.format).toBe("markup")
      expect(captureUpdateMarkup.markup).not.toBe("# Only desc changed")
    })
  )

  it.effect("updates title field", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
      const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

      const result = yield* updateIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1"),
        title: "Brand New Title"
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.updated).toBe(true)
      expect(captureUpdateDoc.operations?.title).toBe("Brand New Title")
    })
  )

  it.effect("fails with PersonNotFoundError for unknown assignee in updateIssue", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [issue],
        statuses,
        persons: [],
        channels: []
      })

      const error = yield* Effect.flip(
        updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          assignee: email("unknown@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)
      )

      expect(error._tag).toBe("PersonNotFoundError")
      expect((error as PersonNotFoundError).identifier).toBe("unknown@example.com")
    })
  )
})

describe("Issues Coverage - getIssue assignee person not found", () => {
  it.effect("returns undefined assignee when issue has assignee ref but person doc not found", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, assignee: "person-gone" as Ref<Person> })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, persons: [] })

      const result = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.assignee).toBeUndefined()
      expect(result.assigneeRef).toBeUndefined()
    })
  )
})

describe("Issues Coverage - getIssue detail branches", () => {
  it.effect("returns parentIssue, subIssues, and estimation when present", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const parentInfo: IssueParentInfo = {
        identifier: "TEST-1",
        parentId: "parent-1" as Ref<HulyIssue>,
        parentTitle: "Parent",
        space: "project-1" as Ref<Space>
      }
      const issue = makeIssue({
        identifier: "TEST-2",
        number: 2,
        attachedTo: parentInfo.parentId,
        parents: [parentInfo],
        subIssues: 2,
        estimation: 8
      })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const result = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-2")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.parentIssue).toBe("TEST-1")
      expect(result.subIssues).toBe(2)
      expect(result.estimation).toBe(8)
    })
  )

  it.effect("returns IssueNotFoundError for a non-numeric identifier without fallback lookup", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

      const error = yield* Effect.flip(
        getIssue({ project: projectIdentifier("TEST"), identifier: issueIdentifier("NOT-A-NUMBER") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )
      )

      expect(error._tag).toBe("IssueNotFoundError")
    })
  )

  it.effect("uses a stable ref-derived status name when issue status metadata is malformed", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1 })
      const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const result = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.status).toBe("status-open")
    })
  )
})

describe("Issues Coverage - startDate operation paths", () => {
  it.effect("writes an explicitly supplied startDate on create", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({
        project: projectIdentifier("TEST"),
        title: "Scheduled",
        startDate: Timestamp.make(1700000000000)
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(captureAddCollection.attributes?.startDate).toBe(1700000000000)
    })
  )

  it.effect("writes an explicit null startDate on create", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({ project: projectIdentifier("TEST"), title: "Unscheduled", startDate: null }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      expect(captureAddCollection.attributes).toHaveProperty("startDate", null)
    })
  )

  it.effect("omits startDate entirely on create when it is not supplied", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST", sequence: 1 })
      const captureAddCollection: MockConfig["captureAddCollection"] = {}

      const testLayer = createTestLayerWithMocks({
        projects: [project],
        issues: [],
        statuses: [],
        captureAddCollection,
        updateDocResult: { object: { sequence: 2 } }
      })

      yield* createIssue({ project: projectIdentifier("TEST"), title: "No schedule" }).pipe(
        Effect.provide(testLayer),
        withDiagnostics
      )

      // A Huly build predating the upstream attribute must not receive the key at all.
      expect(captureAddCollection.attributes).not.toHaveProperty("startDate")
    })
  )

  it.effect("projects a stored startDate on the issue detail read", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const issue = makeIssue({ identifier: "TEST-1", number: 1, startDate: Timestamp.make(1700000000000) })
      const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

      const result = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      expect(result.startDate).toBe(1700000000000)
    })
  )

  it.effect("omits startDate from the detail read for a stored null and for a missing attribute alike", () =>
    Effect.gen(function* () {
      const project = makeProject({ identifier: "TEST" })
      const storedNull = makeIssue({ identifier: "TEST-1", number: 1, startDate: null })
      const absent = makeIssue({ identifier: "TEST-2", number: 2 })
      const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]

      const testLayer = createTestLayerWithMocks({ projects: [project], issues: [storedNull, absent], statuses })

      const nullResult = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-1")
      }).pipe(Effect.provide(testLayer), withDiagnostics)
      const absentResult = yield* getIssue({
        project: projectIdentifier("TEST"),
        identifier: issueIdentifier("TEST-2")
      }).pipe(Effect.provide(testLayer), withDiagnostics)

      // Documented behaviour, mirroring dueDate: the projection collapses a stored
      // null and an absent attribute into the same omitted field.
      expect(nullResult.startDate).toBeUndefined()
      expect(absentResult.startDate).toBeUndefined()
    })
  )
})
