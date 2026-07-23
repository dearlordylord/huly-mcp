import { describe, it } from "@effect/vitest"
import type { Channel, Person, SocialIdentity } from "@hcengineering/contact"
import type { Attribute, Class as HulyClass, Doc, FindResult, PersonId, Ref, Space, Status } from "@hcengineering/core"
import { SocialIdType } from "@hcengineering/core"
import type { TaskType } from "@hcengineering/task"
import {
  type Issue as HulyIssue,
  IssuePriority,
  type Project as HulyProject,
  TimeReportDayType
} from "@hcengineering/tracker"
import { Effect } from "effect"
import { expect } from "vitest"
import { DEFAULT_LIMIT, NonEmptyString, NonNegativeNumber } from "../../../src/domain/schemas/shared.js"
import { HulyClient, type HulyClientOperations } from "../../../src/huly/client.js"
import { Diagnostics, makeDiagnosticsScope } from "../../../src/huly/diagnostics.js"
import type { IssueNotFoundError, ProjectNotFoundError } from "../../../src/huly/errors.js"
import { contact, core, task, tracker } from "../../../src/huly/huly-plugins.js"
import { findPersonByEmailOrName } from "../../../src/huly/operations/contacts-shared.js"
import {
  findProject,
  findProjectAndIssue,
  findProjectWithStatuses,
  parseIssueIdentifier,
  priorityToString,
  stringToPriority,
  zeroAsUnset
} from "../../../src/huly/operations/issues-shared.js"
import {
  clampLimit,
  findByNameOrId,
  findByNameOrIdOrFail,
  findOneOrFail
} from "../../../src/huly/operations/query-helpers.js"
import { toRef, validatePersonUuid } from "../../../src/huly/operations/sdk-boundary.js"
import { assertAt, assertExists } from "../../../src/utils/assertions.js"
import { withDiagnostics } from "../../helpers/diagnostics.js"

const toFindResult = <T extends Doc>(docs: Array<T>): FindResult<T> => {
  const result = docs as FindResult<T>
  result.total = docs.length
  return result
}

const asProject = (v: unknown) => v as HulyProject
const asPerson = (v: unknown) => v as Person

const makeProject = (overrides?: Partial<HulyProject>): HulyProject =>
  asProject({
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
    createdOn: 0,
    ...overrides
  })

const makeIssue = (overrides?: Partial<HulyIssue>): HulyIssue => {
  const result: HulyIssue = {
    _id: "issue-1" as Ref<HulyIssue>,
    _class: tracker.class.Issue,
    space: "project-1" as Ref<HulyProject>,
    identifier: "TEST-1",
    title: "Test Issue",
    description: null,
    status: "status-open" as Ref<Status>,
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
  }
  return result
}

const makeStatus = (overrides?: Partial<Status>): Status => {
  const result: Status = {
    _id: "status-1" as Ref<Status>,
    _class: "core:class:Status" as Ref<HulyClass<Status>>,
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

const makePerson = (overrides?: Partial<Person>): Person =>
  asPerson({
    _id: "person-1" as Ref<Person>,
    _class: contact.class.Person,
    space: "space-1" as Ref<Space>,
    name: "John Doe",
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0,
    ...overrides
  })

const makeChannel = (overrides?: Partial<Channel>): Channel => {
  const result: Channel = {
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
  }
  return result
}

const makeSocialIdentity = (overrides?: Partial<SocialIdentity>): SocialIdentity => {
  const result: SocialIdentity = {
    _id: "social-1" as Ref<SocialIdentity> & PersonId,
    _class: contact.class.SocialIdentity,
    space: "space-1" as Ref<Space>,
    attachedTo: "person-1" as Ref<Person>,
    attachedToClass: contact.class.Person,
    collection: "socialIds",
    type: SocialIdType.EMAIL,
    value: "member@example.com",
    key: "email:member@example.com",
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
  persons?: Array<Person>
  channels?: Array<Channel>
  socialIdentities?: Array<SocialIdentity>
  statusQueryFails?: boolean
  modelStatuses?: Array<Status>
  modelStatusQueryFails?: boolean
}

const createTestLayerWithMocks = (config: MockConfig) => {
  const projects = config.projects ?? []
  const issues = config.issues ?? []
  const statuses = config.statuses ?? []
  const modelStatuses = config.modelStatuses ?? []
  const persons = config.persons ?? []
  const channels = config.channels ?? []
  const socialIdentities = config.socialIdentities ?? []

  const findAllImpl: HulyClientOperations["findAll"] = ((_class: unknown, query: unknown, _options: unknown) => {
    if (String(_class) === String(core.class.Status)) {
      if (config.statusQueryFails) {
        return Effect.fail({ _tag: "HulyConnectionError", message: "Status query failed" } as never)
      }
      const q = query as Record<string, unknown>
      const inQuery = q._id as { $in?: Array<Ref<Status>> } | undefined
      if (inQuery?.$in) {
        const filtered = statuses.filter(s => inQuery.$in!.includes(s._id))
        return Effect.succeed(toFindResult(filtered))
      }
      return Effect.succeed(toFindResult(statuses))
    }
    if (_class === tracker.class.Issue) {
      return Effect.succeed(toFindResult(issues))
    }
    if (_class === contact.class.Channel) {
      const q = query as Record<string, unknown>
      let filtered = channels
      if (q.value !== undefined) {
        const value = q.value as { $like?: string } | string
        if (typeof value === "string") {
          filtered = filtered.filter(c => c.value === value)
        }
      }
      if (q.provider !== undefined) {
        filtered = filtered.filter(c => c.provider === q.provider)
      }
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === contact.class.Person) {
      return Effect.succeed(toFindResult(persons))
    }
    return Effect.succeed(toFindResult([]))
  }) as HulyClientOperations["findAll"]

  const findAllInModelImpl: HulyClientOperations["findAllInModel"] = ((_class: unknown, query: unknown) => {
    if (String(_class) === String(core.class.Status)) {
      if (config.modelStatusQueryFails) {
        return Effect.fail({ _tag: "HulyConnectionError", message: "Model status query failed" } as never)
      }
      const q = query as Record<string, unknown>
      const inQuery = q._id as { $in?: Array<Ref<Status>> } | undefined
      if (inQuery?.$in) {
        const filtered = modelStatuses.filter(s => inQuery.$in!.includes(s._id))
        return Effect.succeed(toFindResult(filtered))
      }
      return Effect.succeed(toFindResult(modelStatuses))
    }
    return Effect.succeed(toFindResult([]))
  }) as HulyClientOperations["findAllInModel"]

  const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown, options?: unknown) => {
    if (_class === tracker.class.Project) {
      const q = query as Record<string, unknown>
      const identifier = q.identifier as string | undefined
      const name = q.name as string | undefined
      const found = identifier
        ? projects.find(p => p.identifier === identifier)
        : name
        ? projects.find(p => p.name === name)
        : undefined
      if (found === undefined) return Effect.succeed(undefined)
      const opts = options as { lookup?: Record<string, unknown> } | undefined
      if (opts?.lookup?.type) {
        const projectWithLookup = {
          ...found,
          $lookup: {
            type: {
              _id: "project-type-1",
              statuses: statuses.map(s => ({ _id: s._id }))
            }
          }
        }
        return Effect.succeed(projectWithLookup)
      }
      return Effect.succeed(found)
    }
    if (_class === tracker.class.Issue) {
      const q = query as Record<string, unknown>
      const found = issues.find(i =>
        (q.identifier && i.identifier === q.identifier)
        || (q.number && i.number === q.number)
      )
      return Effect.succeed(found)
    }
    if (_class === contact.class.Channel) {
      const q = query as Record<string, unknown>
      const value = q.value as string | { $like: string } | undefined
      if (typeof value === "string") {
        const found = channels.find(c => c.value === value && (q.provider === undefined || c.provider === q.provider))
        return Effect.succeed(found)
      }
      if (value && typeof value === "object" && "$like" in value) {
        const pattern = value.$like.replace(/%/g, "")
        const found = channels.find(c =>
          c.value.includes(pattern) && (q.provider === undefined || c.provider === q.provider)
        )
        return Effect.succeed(found)
      }
      return Effect.succeed(undefined)
    }
    if (_class === contact.class.Person) {
      const q = query as Record<string, unknown>
      if (q._id) {
        const found = persons.find(p => p._id === q._id)
        return Effect.succeed(found)
      }
      if (q.name) {
        if (typeof q.name === "string") {
          const found = persons.find(p => p.name === q.name)
          return Effect.succeed(found)
        }
        if (typeof q.name === "object" && "$like" in (q.name as Record<string, unknown>)) {
          const pattern = assertExists((q.name as { readonly $like?: string }).$like).replace(/%/g, "")
          const found = persons.find(p => p.name.includes(pattern))
          return Effect.succeed(found)
        }
      }
      return Effect.succeed(undefined)
    }
    if (_class === contact.class.SocialIdentity) {
      const q = query as Record<string, unknown>
      const found = socialIdentities.find(si =>
        (q.type === undefined || si.type === q.type)
        && (q.value === undefined || si.value === q.value)
      )
      return Effect.succeed(found)
    }
    return Effect.succeed(undefined)
  }) as HulyClientOperations["findOne"]

  return HulyClient.testLayer({
    findAll: findAllImpl,
    findAllInModel: findAllInModelImpl,
    findOne: findOneImpl
  })
}

describe("operations helpers", () => {
  describe("toRef", () => {
    it("converts a domain identifier to Ref without changing the runtime value", () => {
      const id = NonEmptyString.make("some-id")
      const ref = toRef<Doc>(id)
      expect(ref).toBe(id)
    })

    it("preserves an existing SDK Ref without changing the runtime value", () => {
      const existingRef = "doc-1" as Ref<Doc>
      const ref = toRef<Doc>(existingRef)
      expect(ref).toBe(existingRef)
    })
  })

  describe("zeroAsUnset", () => {
    it("returns undefined for zero", () => {
      expect(zeroAsUnset(NonNegativeNumber.make(0))).toBeUndefined()
    })

    it("returns PositiveNumber for positive values", () => {
      const result = zeroAsUnset(NonNegativeNumber.make(5))
      expect(result).toBe(5)
    })
  })

  describe("clampLimit", () => {
    it("uses DEFAULT_LIMIT when undefined", () => {
      expect(clampLimit(undefined)).toBe(DEFAULT_LIMIT)
    })

    it("uses provided value when under max", () => {
      expect(clampLimit(25)).toBe(25)
    })

    it("clamps to MAX_LIMIT (200) when over", () => {
      expect(clampLimit(500)).toBe(200)
    })
  })

  describe("validatePersonUuid", () => {
    it.effect("returns undefined for undefined input", () =>
      Effect.gen(function*() {
        const result = yield* validatePersonUuid(undefined)
        expect(result).toBeUndefined()
      }))

    it.effect("returns valid UUID", () =>
      Effect.gen(function*() {
        const result = yield* validatePersonUuid("550e8400-e29b-41d4-a716-446655440000")
        expect(result).toBe("550e8400-e29b-41d4-a716-446655440000")
      }))

    it.effect("fails for invalid UUID format", () =>
      Effect.gen(function*() {
        const error = yield* Effect.flip(validatePersonUuid("not-a-uuid"))
        expect(error._tag).toBe("InvalidPersonUuidError")
      }))
  })

  describe("findByNameOrIdOrFail", () => {
    it.effect("returns the fallback match when the primary ID query misses", () => {
      const project = makeProject({ _id: "project-2" as Ref<HulyProject>, name: "Fallback Match" })
      return Effect.gen(function*() {
        const client = yield* HulyClient

        const result = yield* findByNameOrIdOrFail(
          client,
          tracker.class.Project,
          { _id: toRef<HulyProject>("missing-project") },
          { name: "Fallback Match" },
          () => new Error("not found")
        )

        expect(result._id).toBe("project-2")
      }).pipe(Effect.provide(createTestLayerWithMocks({ projects: [project] })))
    })

    it.effect("fails with the supplied error when both queries miss", () =>
      Effect.gen(function*() {
        const client = yield* HulyClient

        const error = yield* Effect.flip(
          findByNameOrIdOrFail(
            client,
            tracker.class.Project,
            { _id: toRef<HulyProject>("missing-project") },
            { name: "Missing" },
            () => new Error("not found")
          )
        )

        expect(error.message).toBe("not found")
      }).pipe(Effect.provide(createTestLayerWithMocks({ projects: [] }))))
  })

  describe("parseIssueIdentifier", () => {
    it("parses full identifier like TEST-123", () => {
      const result = parseIssueIdentifier("TEST-123", "PROJ")
      expect(result.fullIdentifier).toBe("TEST-123")
      expect(result.number).toBe(123)
    })

    it("parses lowercase identifier like test-5", () => {
      const result = parseIssueIdentifier("test-5", "PROJ")
      expect(result.fullIdentifier).toBe("TEST-5")
      expect(result.number).toBe(5)
    })

    it("parses pure numeric identifier", () => {
      const result = parseIssueIdentifier("42", "PROJ")
      expect(result.fullIdentifier).toBe("PROJ-42")
      expect(result.number).toBe(42)
    })

    it("parses numeric identifier (number type)", () => {
      const result = parseIssueIdentifier(99, "PROJ")
      expect(result.fullIdentifier).toBe("PROJ-99")
      expect(result.number).toBe(99)
    })

    it("returns raw string when it doesn't match any pattern", () => {
      const result = parseIssueIdentifier("random-text-here", "PROJ")
      expect(result.fullIdentifier).toBe("random-text-here")
      expect(result.number).toBeNull()
    })
  })

  describe("priorityToString", () => {
    it("converts Urgent", () => {
      expect(priorityToString(IssuePriority.Urgent)).toBe("urgent")
    })

    it("converts High", () => {
      expect(priorityToString(IssuePriority.High)).toBe("high")
    })

    it("converts Medium", () => {
      expect(priorityToString(IssuePriority.Medium)).toBe("medium")
    })

    it("converts Low", () => {
      expect(priorityToString(IssuePriority.Low)).toBe("low")
    })

    it("converts NoPriority", () => {
      expect(priorityToString(IssuePriority.NoPriority)).toBe("no-priority")
    })
  })

  describe("stringToPriority", () => {
    it("converts 'urgent'", () => {
      expect(stringToPriority("urgent")).toBe(IssuePriority.Urgent)
    })

    it("converts 'high'", () => {
      expect(stringToPriority("high")).toBe(IssuePriority.High)
    })

    it("converts 'medium'", () => {
      expect(stringToPriority("medium")).toBe(IssuePriority.Medium)
    })

    it("converts 'low'", () => {
      expect(stringToPriority("low")).toBe(IssuePriority.Low)
    })

    it("converts 'no-priority'", () => {
      expect(stringToPriority("no-priority")).toBe(IssuePriority.NoPriority)
    })
  })

  describe("findOneOrFail", () => {
    it.effect("returns document when found", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const testLayer = createTestLayerWithMocks({ projects: [project] })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findOneOrFail(
          client,
          tracker.class.Project,
          { identifier: "TEST" },
          () => ({ _tag: "NotFound" as const })
        )

        expect(result.identifier).toBe("TEST")
      }))

    it.effect("fails with error when not found", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({ projects: [] })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const error = yield* Effect.flip(
          findOneOrFail(
            client,
            tracker.class.Project,
            { identifier: "NONEXISTENT" },
            () => ({ _tag: "NotFound" as const })
          )
        )

        expect(error._tag).toBe("NotFound")
      }))
  })

  describe("findByNameOrId", () => {
    it.effect("returns result from primary query when found", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const testLayer = createTestLayerWithMocks({ projects: [project] })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findByNameOrId(
          client,
          tracker.class.Project,
          { identifier: "TEST" },
          { identifier: "FALLBACK" }
        )

        expect(result).toBeDefined()
        expect(result!.identifier).toBe("TEST")
      }))

    it.effect("falls back to second query when primary returns nothing", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "FALLBACK" })
        const testLayer = createTestLayerWithMocks({ projects: [project] })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findByNameOrId(
          client,
          tracker.class.Project,
          { identifier: "PRIMARY" },
          { identifier: "FALLBACK" }
        )

        expect(result).toBeDefined()
        expect(result!.identifier).toBe("FALLBACK")
      }))

    it.effect("returns undefined when neither query matches", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({ projects: [] })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findByNameOrId(
          client,
          tracker.class.Project,
          { identifier: "PRIMARY" },
          { identifier: "FALLBACK" }
        )

        expect(result).toBeUndefined()
      }))
  })

  describe("findProject", () => {
    it.effect("returns client and project when found", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const testLayer = createTestLayerWithMocks({ projects: [project] })

        const result = yield* findProject("TEST").pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.project.identifier).toBe("TEST")
        expect(result.client).toBeDefined()
        expect(result.client.findOne).toBeDefined()
        expect(result.client.findAll).toBeDefined()
      }))

    it.effect("fails with ProjectNotFoundError when not found", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({ projects: [] })

        const error = yield* Effect.flip(findProject("NONEXISTENT").pipe(Effect.provide(testLayer), withDiagnostics))

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      }))
  })

  describe("findProjectWithStatuses", () => {
    it.effect("fails with ProjectNotFoundError when project not found", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({ projects: [], statuses: [] })

        const error = yield* Effect.flip(
          findProjectWithStatuses("NONEXISTENT").pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      }))

    it.effect("returns project with resolved statuses", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const openStatus = makeStatus({
          _id: "status-open" as Ref<Status>,
          name: "Open",
          category: task.statusCategory.Active
        })
        const doneStatus = makeStatus({
          _id: "status-done" as Ref<Status>,
          name: "Done",
          category: task.statusCategory.Won
        })
        const canceledStatus = makeStatus({
          _id: "status-canceled" as Ref<Status>,
          name: "Canceled",
          category: task.statusCategory.Lost
        })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses: [openStatus, doneStatus, canceledStatus]
        })

        const result = yield* findProjectWithStatuses("TEST").pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.project.identifier).toBe("TEST")
        expect(result.statuses).toHaveLength(3)

        const open = result.statuses.find(s => s.name === "Open")
        expect(open?.category).toBe("Active")

        const done = result.statuses.find(s => s.name === "Done")
        expect(done?.category).toBe("Won")

        const canceled = result.statuses.find(s => s.name === "Canceled")
        expect(canceled?.category).toBe("Lost")
      }))

    it.effect("uses fallback when status query fails", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const statuses = [
          makeStatus({ _id: "tracker:status:done-task" as Ref<Status>, name: "Done" }),
          makeStatus({ _id: "tracker:status:canceled-item" as Ref<Status>, name: "Cancel" })
        ]

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses,
          statusQueryFails: true
        })

        const diagnostics = yield* makeDiagnosticsScope
        const result = yield* findProjectWithStatuses("TEST").pipe(
          Effect.provide(testLayer),
          Effect.provideService(Diagnostics, diagnostics.service)
        )
        const warnings = yield* diagnostics.drainWarnings

        expect(result.project.identifier).toBe("TEST")
        expect(result.statuses).toHaveLength(2)

        const doneStatus = result.statuses.find(s => s.name === "done-task")
        expect(doneStatus).toBeDefined()
        expect(doneStatus!.category).toBe("unknown")

        const canceledStatus = result.statuses.find(s => s.name === "canceled-item")
        expect(canceledStatus).toBeDefined()
        expect(canceledStatus!.category).toBe("unknown")
        expect(warnings).toHaveLength(1)
        expect(assertAt(warnings, 0).code).toBe("status_metadata_unresolved")
      }))

    it.effect("uses model status metadata when the server status query fails", () =>
      Effect.gen(function*() {
        const statusId = "status-open" as Ref<Status>
        const project = makeProject({ identifier: "TEST", defaultIssueStatus: statusId })
        const status = makeStatus({
          _id: statusId,
          name: "Open",
          category: task.statusCategory.Active
        })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses: [status],
          statusQueryFails: true,
          modelStatuses: [status]
        })

        const result = yield* findProjectWithStatuses("TEST").pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.statuses).toEqual([
          { _id: statusId, name: "Open", category: "Active" }
        ])
      }))

    it.effect("falls back to the server when the model status lookup fails", () =>
      Effect.gen(function*() {
        const statusId = "status-open" as Ref<Status>
        const project = makeProject({ identifier: "TEST", defaultIssueStatus: statusId })
        const status = makeStatus({
          _id: statusId,
          name: "Open",
          category: task.statusCategory.Active
        })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses: [status],
          modelStatusQueryFails: true
        })

        const diagnostics = yield* makeDiagnosticsScope
        const result = yield* findProjectWithStatuses("TEST").pipe(
          Effect.provide(testLayer),
          Effect.provideService(Diagnostics, diagnostics.service)
        )
        const warnings = yield* diagnostics.drainWarnings

        expect(result.statuses).toEqual([
          { _id: statusId, name: "Open", category: "Active" }
        ])
        expect(warnings).toHaveLength(0)
      }))

    it.effect("warns with both errors when model and server status lookups fail", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const status = makeStatus({ _id: "tracker:status:done-task" as Ref<Status>, name: "Done" })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses: [status],
          statusQueryFails: true,
          modelStatusQueryFails: true
        })

        const diagnostics = yield* makeDiagnosticsScope
        const result = yield* findProjectWithStatuses("TEST").pipe(
          Effect.provide(testLayer),
          Effect.provideService(Diagnostics, diagnostics.service)
        )
        const warnings = yield* diagnostics.drainWarnings

        expect(result.statuses).toHaveLength(1)
        expect(assertAt(result.statuses, 0).category).toBe("unknown")
        expect(warnings).toHaveLength(1)
        expect(assertAt(warnings, 0).code).toBe("status_metadata_unresolved")
        expect(assertAt(warnings, 0).message).toContain("Model error: Model status query failed")
        expect(assertAt(warnings, 0).message).toContain("Remote error: Status query failed")
      }))

    it.effect("returns empty statuses when project type has no statuses", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })

        // Override findOne to return project with $lookup.type but no statuses
        const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown, options?: unknown) => {
          if (_class === tracker.class.Project) {
            const opts = options as { lookup?: Record<string, unknown> } | undefined
            if (opts?.lookup?.type) {
              return Effect.succeed({
                ...project,
                $lookup: {
                  type: {
                    _id: "project-type-1",
                    statuses: undefined
                  }
                }
              })
            }
            return Effect.succeed(project)
          }
          return Effect.succeed(undefined)
        }) as HulyClientOperations["findOne"]

        const testLayer = HulyClient.testLayer({
          findOne: findOneImpl,
          findAll: (() => Effect.succeed(toFindResult([]))) as HulyClientOperations["findAll"]
        })

        const result = yield* findProjectWithStatuses("TEST").pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.statuses).toEqual([])
      }))

    it.effect("handles status with no category", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const statusNoCategory = makeStatus({
          _id: "status-no-cat" as Ref<Status>,
          name: "Backlog"
          // no category set
        })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          statuses: [statusNoCategory]
        })

        const result = yield* findProjectWithStatuses("TEST").pipe(Effect.provide(testLayer), withDiagnostics)

        const backlog = result.statuses.find(s => s.name === "Backlog")
        expect(backlog?.category).toBe("unknown")
      }))
  })

  describe("findProjectAndIssue", () => {
    it.effect("returns project and issue by full identifier", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue]
        })

        const result = yield* findProjectAndIssue({ project: "TEST", identifier: "TEST-1" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.project.identifier).toBe("TEST")
        expect(result.issue.identifier).toBe("TEST-1")
      }))

    it.effect("falls back to number-based lookup", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "PROJ" })
        // Issue identifier differs from the full identifier that parseIssueIdentifier would build.
        // parseIssueIdentifier("42", "PROJ") produces fullIdentifier "PROJ-42",
        // but the issue's identifier is "PROJ-042". So the first lookup (by identifier) fails,
        // and the fallback (by number: 42) succeeds.
        const issue = makeIssue({ identifier: "PROJ-042", number: 42 })

        const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown) => {
          if (_class === tracker.class.Project) {
            const q = query as Record<string, unknown>
            if (q.identifier === "PROJ") return Effect.succeed(project)
            return Effect.succeed(undefined)
          }
          if (_class === tracker.class.Issue) {
            const q = query as Record<string, unknown>
            if (q.identifier !== undefined) {
              const found = [issue].find(i => i.identifier === q.identifier)
              return Effect.succeed(found)
            }
            if (q.number !== undefined) {
              const found = [issue].find(i => i.number === q.number)
              return Effect.succeed(found)
            }
            return Effect.succeed(undefined)
          }
          return Effect.succeed(undefined)
        }) as HulyClientOperations["findOne"]

        const testLayer = HulyClient.testLayer({
          findOne: findOneImpl,
          findAll: (() => Effect.succeed(toFindResult([]))) as HulyClientOperations["findAll"]
        })

        const result = yield* findProjectAndIssue({ project: "PROJ", identifier: "42" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.issue.identifier).toBe("PROJ-042")
        expect(result.issue.number).toBe(42)
      }))

    it.effect("fails with IssueNotFoundError when issue not found", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: []
        })

        const error = yield* Effect.flip(
          findProjectAndIssue({ project: "TEST", identifier: "TEST-999" }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("IssueNotFoundError")
        expect((error as IssueNotFoundError).identifier).toBe("TEST-999")
      }))

    it.effect("fails with ProjectNotFoundError when project not found", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [] })

        const error = yield* Effect.flip(
          findProjectAndIssue({ project: "NONEXISTENT", identifier: "1" }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("ProjectNotFoundError")
      }))

    it.effect("returns issue found only by number fallback (identifier not matched directly)", () =>
      Effect.gen(function*() {
        const project = makeProject({ identifier: "TEST" })
        // Issue has a different identifier format than what parseIssueIdentifier("10", "TEST") builds ("TEST-10").
        // The issue's actual identifier is "TEST-010", so the first lookup by identifier fails,
        // forcing the number-based fallback.
        const issue = makeIssue({ identifier: "TEST-010", number: 10 })

        const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown) => {
          if (_class === tracker.class.Project) {
            const q = query as Record<string, unknown>
            if (q.identifier === "TEST") return Effect.succeed(project)
            return Effect.succeed(undefined)
          }
          if (_class === tracker.class.Issue) {
            const q = query as Record<string, unknown>
            if (q.identifier !== undefined) {
              const found = [issue].find(i => i.identifier === q.identifier)
              return Effect.succeed(found)
            }
            if (q.number !== undefined) {
              const found = [issue].find(i => i.number === q.number)
              return Effect.succeed(found)
            }
            return Effect.succeed(undefined)
          }
          return Effect.succeed(undefined)
        }) as HulyClientOperations["findOne"]

        const testLayer = HulyClient.testLayer({
          findOne: findOneImpl,
          findAll: (() => Effect.succeed(toFindResult([]))) as HulyClientOperations["findAll"]
        })

        const result = yield* findProjectAndIssue({ project: "TEST", identifier: "10" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.issue.number).toBe(10)
        expect(result.issue.identifier).toBe("TEST-010")
        expect(result.project.identifier).toBe("TEST")
      }))
  })

  describe("findPersonByEmailOrName", () => {
    it.effect("finds person by exact email channel match", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })
        const channel = makeChannel({
          attachedTo: "person-1" as Ref<Doc>,
          value: "john@example.com"
        })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: [channel]
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "john@example.com")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-1")
      }))

    it.effect("finds person by exact name match when email not found", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: []
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "John Doe")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-1")
      }))

    it.effect("finds person by substring email channel match via $like", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })
        const channel = makeChannel({
          attachedTo: "person-1" as Ref<Doc>,
          value: "john@example.com"
        })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: [channel]
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        // Use a substring that won't match exactly
        const result = yield* findPersonByEmailOrName(client, "john@exam")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-1")
      }))

    it.effect("finds person by substring name match via $like", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: []
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "ohn Do")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-1")
      }))

    it.effect("returns undefined when no match at all", () =>
      Effect.gen(function*() {
        const testLayer = createTestLayerWithMocks({
          persons: [],
          channels: []
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "nobody@nowhere.com")

        expect(result).toBeUndefined()
      }))

    it.effect("finds person via email channel even when person lookup for channel returns undefined", () =>
      Effect.gen(function*() {
        // Channel exists but person behind it doesn't -- should fall through to name match
        const channel = makeChannel({
          attachedTo: "nonexistent" as Ref<Doc>,
          value: "orphan@example.com"
        })
        const personByName = makePerson({ _id: "person-2" as Ref<Person>, name: "orphan@example.com" })

        const testLayer = createTestLayerWithMocks({
          persons: [personByName],
          channels: [channel]
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "orphan@example.com")

        // Should find by exact name match (step 2) after channel person lookup fails
        expect(result).toBeDefined()
        expect(result!._id).toBe("person-2")
      }))

    it.effect("finds person by SocialIdentity email (workspace member without Channel)", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-ws" as Ref<Person>, name: "Workspace Member" })
        const identity = makeSocialIdentity({
          attachedTo: "person-ws" as Ref<Person>,
          value: "ws-member@example.com"
        })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: [],
          socialIdentities: [identity]
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "ws-member@example.com")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-ws")
      }))

    it.effect("SocialIdentity match takes priority over Channel match", () =>
      Effect.gen(function*() {
        const socialPerson = makePerson({ _id: "person-social" as Ref<Person>, name: "Social Person" })
        const channelPerson = makePerson({ _id: "person-channel" as Ref<Person>, name: "Channel Person" })
        const identity = makeSocialIdentity({
          attachedTo: "person-social" as Ref<Person>,
          value: "shared@example.com"
        })
        const channel = makeChannel({
          attachedTo: "person-channel" as Ref<Doc>,
          value: "shared@example.com"
        })

        const testLayer = createTestLayerWithMocks({
          persons: [socialPerson, channelPerson],
          channels: [channel],
          socialIdentities: [identity]
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "shared@example.com")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-social")
      }))

    it.effect("falls through to Channel when no SocialIdentity match", () =>
      Effect.gen(function*() {
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Channel Person" })
        const channel = makeChannel({
          attachedTo: "person-1" as Ref<Doc>,
          value: "channel-only@example.com"
        })

        const testLayer = createTestLayerWithMocks({
          persons: [person],
          channels: [channel],
          socialIdentities: []
        })

        const client = yield* HulyClient.pipe(Effect.provide(testLayer), withDiagnostics)
        const result = yield* findPersonByEmailOrName(client, "channel-only@example.com")

        expect(result).toBeDefined()
        expect(result!._id).toBe("person-1")
      }))
  })
})
