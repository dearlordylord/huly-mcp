import { IssueSummaryArraySchema } from "../../../src/domain/schemas/issues-results.js"
import { describe, it } from "@effect/vitest"
import type { Channel, Person, SocialIdentity, UserProfile } from "@hcengineering/contact"
import { SocialIdType } from "@hcengineering/core"
import type {
  Attribute,
  Blob,
  Class,
  Doc,
  FindResult,
  MarkupBlobRef,
  PersonId,
  Ref,
  Space,
  Status
} from "@hcengineering/core"
import type { TagElement, TagReference } from "@hcengineering/tags"
import type { TaskType } from "@hcengineering/task"
import {
  type Component as HulyComponent,
  type Issue as HulyIssue,
  type IssueParentInfo,
  IssuePriority,
  type Milestone as HulyMilestone,
  MilestoneStatus,
  type Project as HulyProject,
  TimeReportDayType
} from "@hcengineering/tracker"
import { Effect, Schema } from "effect"
import { expect } from "vitest"
import type { ListIssuesInput } from "../../../src/domain/schemas/issues.js"
import { HulyClient, type HulyClientOperations } from "../../../src/huly/client.js"
import { Diagnostics, makeDiagnosticsScope } from "../../../src/huly/diagnostics.js"
import type {
  InvalidStatusError,
  IssueNotFoundError,
  PersonNotFoundError,
  ProjectNotFoundError
} from "../../../src/huly/errors.js"
import {
  addLabel,
  createIssue,
  getIssue,
  listIssues as listIssuesOperation,
  updateIssue
} from "../../../src/huly/operations/issues.js"
import { assertAt, assertExists } from "../../../src/utils/assertions.js"

import { contact, core, tags, task, tracker } from "../../../src/huly/huly-plugins.js"
import { toSocialIdentityRef } from "../../../src/huly/operations/sdk-boundary.js"
import {
  colorCode,
  email,
  issueIdentifier,
  type MilestoneId,
  type MilestoneLabel,
  milestoneId,
  milestoneIdentifier,
  milestoneLabel,
  personName,
  projectIdentifier,
  statusName
} from "../../helpers/brands.js"
import { withDiagnostics } from "../../helpers/diagnostics.js"
import { corePersonId, docRef, spaceRef } from "../../helpers/huly-sdk.js"
import { capturedMarkupChildNodes, capturedMarkupReferenceNodes } from "../../helpers/markup-capture.js"
import { listIssuesParams } from "../../helpers/parsed-params.js"

const listIssues = (input: ListIssuesInput) =>
  listIssuesOperation(listIssuesParams(input)).pipe(Effect.flatMap(Schema.decodeUnknownEffect(IssueSummaryArraySchema)))

// Helper to create properly typed FindResult for tests
// FindResult<T> = T[] & { total: number; lookupMap?: Record<string, Doc> }
const toFindResult = <T extends Doc>(docs: Array<T>): FindResult<T> => {
  const result = docs as FindResult<T>
  result.total = docs.length
  return result
}

const queryField = (query: unknown, field: string): unknown =>
  typeof query === "object" && query !== null ? Reflect.get(query, field) : undefined

const matchesQueryValue = (value: unknown, filter: unknown): boolean => {
  if (typeof filter !== "object" || filter === null) return value === filter
  const values = Reflect.get(filter, "$in")
  return !Array.isArray(values) || values.includes(value)
}

// --- Mock Data Builders ---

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
  // Object.assign mutates base, avoids exactOptionalPropertyTypes conflict from spread of Partial<T>
  return Object.assign(base, overrides) as HulyProject
}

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

const makeMilestone = (project: HulyProject, id: MilestoneId, label: MilestoneLabel): HulyMilestone => ({
  _id: docRef<HulyMilestone>(id),
  _class: tracker.class.Milestone,
  space: project._id,
  label,
  status: MilestoneStatus.Planned,
  comments: 0,
  targetDate: 1_800_000_000_000,
  modifiedBy: corePersonId("user-1"),
  modifiedOn: 0,
  createdBy: corePersonId("user-1"),
  createdOn: 0
})

const makePerson = (overrides?: Partial<Person>): Person => {
  const base = {
    _id: "person-1" as Ref<Person>,
    _class: contact.class.Person,
    space: "space-1" as Ref<Space>,
    name: "John Doe",
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0
  }
  // Object.assign mutates base, avoids exactOptionalPropertyTypes conflict from spread of Partial<T>
  return Object.assign(base, overrides) as Person
}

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

const makeSocialIdentity = (person: Person, value: string): SocialIdentity => ({
  _id: toSocialIdentityRef(corePersonId(`identity-${person._id}`)),
  _class: contact.class.SocialIdentity,
  space: spaceRef("space-1"),
  attachedTo: person._id,
  attachedToClass: contact.class.Person,
  collection: "socialIds",
  type: SocialIdType.EMAIL,
  value,
  key: `${SocialIdType.EMAIL}:${value}`,
  modifiedBy: corePersonId("user-1"),
  modifiedOn: 0,
  createdBy: corePersonId("user-1"),
  createdOn: 0
})

const makeUserProfile = (person: Person, title: string, id = `profile-${person._id}`): UserProfile => ({
  _id: docRef<UserProfile>(id),
  _class: contact.class.UserProfile,
  space: spaceRef("space-1"),
  title,
  content: docRef<Blob>("profile-content"),
  blobs: {},
  parentInfo: [],
  rank: "0|profile",
  person: person._id,
  modifiedBy: corePersonId("user-1"),
  modifiedOn: 0,
  createdBy: corePersonId("user-1"),
  createdOn: 0
})

const makeTagElement = (overrides?: Partial<TagElement>): TagElement => {
  const result: TagElement = {
    _id: "tag-element-1" as Ref<TagElement>,
    _class: tags.class.TagElement,
    space: "space-1" as Ref<Space>,
    title: "Bug",
    description: "",
    targetClass: tracker.class.Issue,
    color: 0,
    category: tracker.category.Other,
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0,
    ...overrides
  }
  return result
}

const makeTagReference = (overrides?: Partial<TagReference>): TagReference => {
  const result: TagReference = {
    _id: "tag-ref-1" as Ref<TagReference>,
    _class: tags.class.TagReference,
    space: "project-1" as Ref<Space>,
    attachedTo: "issue-1" as Ref<Doc>,
    attachedToClass: tracker.class.Issue,
    collection: "labels",
    title: "Bug",
    color: 0,
    tag: "tag-element-1" as Ref<TagElement>,
    modifiedBy: "user-1" as PersonId,
    modifiedOn: 0,
    createdBy: "user-1" as PersonId,
    createdOn: 0,
    ...overrides
  }
  return result
}

// --- Test Helpers ---

interface MockConfig {
  projects?: Array<HulyProject>
  issues?: Array<HulyIssue>
  statuses?: Array<Status>
  components?: Array<HulyComponent>
  milestones?: Array<HulyMilestone>
  captureMilestoneQueries?: Array<unknown>
  persons?: Array<Person>
  channels?: Array<Channel>
  socialIdentities?: Array<SocialIdentity>
  userProfiles?: Array<UserProfile>
  tagElements?: Array<TagElement>
  tagReferences?: Array<TagReference>
  captureIssueQuery?: { query?: Record<string, unknown>; options?: Record<string, unknown> }
  markupContent?: Record<string, string> // Map of markup ID to markdown content
  // For create tests
  captureUpdateDoc?: { operations?: Record<string, unknown> }
  captureAddCollection?: {
    attributes?: Record<string, unknown>
    id?: string
    class?: unknown
    attachedTo?: unknown
    attachedToClass?: unknown
    collection?: string
  }
  captureCreateDoc?: { attributes?: Record<string, unknown>; id?: string }
  captureUploadMarkup?: { markup?: string; format?: string }
  updateDocResult?: { object?: { sequence?: number } }
}

const createTestLayerWithMocks = (config: MockConfig) => {
  const projects = config.projects ?? []
  const issues = config.issues ?? []
  const statuses = config.statuses ?? []
  const milestones = config.milestones ?? []
  const persons = config.persons ?? []
  const channels = config.channels ?? []
  const socialIdentities = config.socialIdentities ?? []
  const userProfiles = config.userProfiles ?? []
  const tagElements = config.tagElements ?? []
  const tagReferences = config.tagReferences ?? []

  // Mock findAll implementation - uses toFindResult helper for proper typing
  const findAllImpl: HulyClientOperations["findAll"] = ((_class: unknown, query: unknown, options: unknown) => {
    if (_class === tracker.class.Issue) {
      if (config.captureIssueQuery) {
        config.captureIssueQuery.query = query as Record<string, unknown>
        config.captureIssueQuery.options = options as Record<string, unknown>
      }
      // Apply sorting if specified in options
      const opts = options as { sort?: Record<string, number>; lookup?: Record<string, unknown> } | undefined
      const idFilter = queryField(query, "_id")
      let result = issues.filter(
        (issue) =>
          (queryField(query, "space") === undefined || issue.space === queryField(query, "space")) &&
          (idFilter === undefined || matchesQueryValue(issue._id, idFilter))
      )
      if (opts?.sort?.modifiedOn !== undefined) {
        // SortingOrder.Descending = -1, Ascending = 1
        const direction = opts.sort.modifiedOn
        result = result.sort((a, b) => direction * (a.modifiedOn - b.modifiedOn))
      }
      // Add $lookup data for assignee if lookup is requested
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
    if (_class === tracker.class.IssueStatus) {
      return Effect.succeed(toFindResult(statuses))
    }
    if (_class === tracker.class.Component) {
      const components = config.components ?? []
      return Effect.succeed(
        toFindResult(
          components.filter(
            (component) =>
              component.space === queryField(query, "space") &&
              matchesQueryValue(component._id, queryField(query, "_id"))
          )
        )
      )
    }
    if (_class === tracker.class.Milestone) {
      config.captureMilestoneQueries?.push(query)
      const idFilter = queryField(query, "_id")
      const filtered =
        idFilter === undefined
          ? milestones.filter((milestone) => milestone.space === queryField(query, "space"))
          : milestones.filter((milestone) => matchesQueryValue(milestone._id, idFilter))
      return Effect.succeed(toFindResult(filtered))
    }
    // Handle core.class.Status queries (used by findProjectWithStatuses)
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
      const value = queryField(query, "value")
      const filtered = channels.filter((channel) =>
        typeof value === "string"
          ? channel.value === value
          : typeof value === "object" && value !== null && "$like" in value
            ? channel.value.includes(String(Reflect.get(value, "$like")).replaceAll("%", ""))
            : true
      )
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === contact.class.SocialIdentity) {
      const value = queryField(query, "value")
      const filtered = socialIdentities.filter((identity) => identity.value === value)
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === contact.class.UserProfile) {
      const title = queryField(query, "title")
      const filtered = userProfiles.filter((profile) => profile.title === title)
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === contact.class.Person) {
      const idFilter = queryField(query, "_id")
      const nameFilter = queryField(query, "name")
      const filtered = persons.filter(
        (person) =>
          (idFilter === undefined || matchesQueryValue(person._id, idFilter)) &&
          (nameFilter === undefined ||
            (typeof nameFilter === "string"
              ? person.name === nameFilter
              : typeof nameFilter === "object" && nameFilter !== null && "$like" in nameFilter
                ? person.name.includes(String(Reflect.get(nameFilter, "$like")).replaceAll("%", ""))
                : true))
      )
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === tags.class.TagReference) {
      const attachedToFilter = queryField(query, "attachedTo")
      const attachedToClassFilter = queryField(query, "attachedToClass")
      const filtered = tagReferences.filter(
        (tr) =>
          (queryField(query, "space") === undefined || matchesQueryValue(tr.space, queryField(query, "space"))) &&
          (queryField(query, "collection") === undefined || tr.collection === queryField(query, "collection")) &&
          (attachedToFilter === undefined || matchesQueryValue(tr.attachedTo, attachedToFilter)) &&
          tr.attachedToClass === attachedToClassFilter
      )
      return Effect.succeed(toFindResult(filtered))
    }
    if (_class === tags.class.TagElement) {
      const titleFilter = queryField(query, "title")
      const targetClassFilter = queryField(query, "targetClass")
      const filtered = tagElements.filter(
        (tagElement) =>
          tagElement.title === titleFilter &&
          (targetClassFilter === undefined || tagElement.targetClass === targetClassFilter)
      )
      return Effect.succeed(toFindResult(filtered))
    }
    return Effect.succeed(toFindResult([]))
  }) as HulyClientOperations["findAll"]

  const findOneImpl: HulyClientOperations["findOne"] = ((_class: unknown, query: unknown, options?: unknown) => {
    if (_class === tracker.class.Project) {
      const identifier = (query as Record<string, unknown>).identifier as string
      const found = projects.find((p) => p.identifier === identifier)
      if (found === undefined) {
        return Effect.succeed(undefined)
      }
      // Handle lookup option for ProjectType
      const opts = options as { lookup?: Record<string, unknown> } | undefined
      if (opts?.lookup?.type) {
        // Return project with $lookup.type containing statuses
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
      const opts = options as { sort?: Record<string, number> } | undefined
      // Find by identifier or number
      if (q.identifier || q.number) {
        const found = issues.find(
          (i) => (q.identifier && i.identifier === q.identifier) || (q.number && i.number === q.number)
        )
        return Effect.succeed(found)
      }
      // Space-only query (rank queries) - respect sort option
      if (q.space) {
        const matching = issues.filter((i) => i.space === q.space)
        const rankSort = opts?.sort?.rank
        if (rankSort !== undefined) {
          matching.sort((a, b) => rankSort * a.rank.localeCompare(b.rank))
        }
        return Effect.succeed(matching.at(0))
      }
      return Effect.succeed(undefined)
    }
    if (_class === tracker.class.Milestone) {
      const found = milestones.find(
        (milestone) => milestone.space === queryField(query, "space") && milestone._id === queryField(query, "_id")
      )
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
    if (_class === tags.class.TagElement) {
      const q = query as Record<string, unknown>
      // Find by _id or by title + targetClass
      const found = tagElements.find(
        (te) =>
          (q._id && te._id === q._id) ||
          (q.title && q.targetClass && te.title === q.title && te.targetClass === q.targetClass)
      )
      return Effect.succeed(found)
    }
    return Effect.succeed(undefined)
  }) as HulyClientOperations["findOne"]

  const markupContent = config.markupContent ?? {}
  const fetchMarkupImpl: HulyClientOperations["fetchMarkup"] = ((
    _objectClass: unknown,
    _objectId: unknown,
    _objectAttr: unknown,
    id: unknown
  ) => {
    const content = markupContent[id as string] ?? ""
    return Effect.succeed(content)
  }) as HulyClientOperations["fetchMarkup"]

  // Mock updateDoc - captures operation and returns incremented sequence
  const updateDocImpl: HulyClientOperations["updateDoc"] = ((
    _class: unknown,
    _space: unknown,
    _objectId: unknown,
    operations: unknown
  ) => {
    if (config.captureUpdateDoc) {
      config.captureUpdateDoc.operations = operations as Record<string, unknown>
    }
    // Return project with incremented sequence
    const project = assertAt(projects, 0)
    const sequence = config.updateDocResult?.object?.sequence ?? project.sequence + 1
    return Effect.succeed({ object: { sequence } } as never)
  }) as HulyClientOperations["updateDoc"]

  // Mock addCollection - captures attributes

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
      config.captureAddCollection.attachedTo = _attachedTo
      config.captureAddCollection.attachedToClass = _attachedToClass
      config.captureAddCollection.collection = _collection as string
    }
    return Effect.succeed((id ?? "new-issue-id") as Ref<Doc>)
  }) as HulyClientOperations["addCollection"]

  // Mock createDoc - captures attributes for tag creation

  const createDocImpl: HulyClientOperations["createDoc"] = ((
    _class: unknown,
    _space: unknown,
    attributes: unknown,
    id?: unknown
  ) => {
    if (config.captureCreateDoc) {
      config.captureCreateDoc.attributes = attributes as Record<string, unknown>
      config.captureCreateDoc.id = id as string
    }
    // If creating a tag element, add it to the tagElements array for subsequent findOne
    if (_class === tags.class.TagElement && id) {
      const newTag = makeTagElement({ _id: id as Ref<TagElement>, ...(attributes as Partial<TagElement>) })
      tagElements.push(newTag)
    }
    return Effect.succeed((id ?? "new-doc-id") as Ref<Doc>)
  }) as HulyClientOperations["createDoc"]

  // Mock uploadMarkup - captures markup content

  // eslint-disable-next-line no-restricted-syntax -- mock function signature (unknown params) doesn't overlap with typed signature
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

  return HulyClient.testLayer({
    findAll: findAllImpl,
    findOne: findOneImpl,
    fetchMarkup: fetchMarkupImpl,
    updateDoc: updateDocImpl,
    addCollection: addCollectionImpl,
    uploadMarkup: uploadMarkupImpl,
    createDoc: createDocImpl
  })
}

// --- Tests ---

describe("listIssues", () => {
  describe("basic functionality", () => {
    it.effect("returns issues for a project", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        // Input: older issue first (opposite of expected output order)
        const issues = [
          makeIssue({ _id: docRef<HulyIssue>("issue-2"), identifier: "TEST-2", title: "Issue 2", modifiedOn: 1000 }),
          makeIssue({ _id: docRef<HulyIssue>("issue-1"), identifier: "TEST-1", title: "Issue 1", modifiedOn: 2000 })
        ]
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues, statuses })

        const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result).toHaveLength(2)
        // Expect sorted by modifiedOn descending (newer first)
        expect(assertAt(result, 0).issueId).toBe("issue-1")
        expect(assertAt(result, 0).identifier).toBe("TEST-1")
        expect(assertAt(result, 1).issueId).toBe("issue-2")
        expect(assertAt(result, 1).identifier).toBe("TEST-2")
      })
    )

    it.effect("transforms priority correctly", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issues = [
          makeIssue({ identifier: "TEST-1", priority: IssuePriority.Urgent, modifiedOn: 1000 }),
          makeIssue({ identifier: "TEST-2", priority: IssuePriority.High, modifiedOn: 5000 }),
          makeIssue({ identifier: "TEST-3", priority: IssuePriority.Medium, modifiedOn: 2000 }),
          makeIssue({ identifier: "TEST-4", priority: IssuePriority.Low, modifiedOn: 4000 }),
          makeIssue({ identifier: "TEST-5", priority: IssuePriority.NoPriority, modifiedOn: 3000 })
        ]
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues, statuses })

        const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        const byIdentifier = (id: string) => result.find((r) => r.identifier === id)
        expect(byIdentifier("TEST-1")?.priority).toBe("urgent")
        expect(byIdentifier("TEST-2")?.priority).toBe("high")
        expect(byIdentifier("TEST-3")?.priority).toBe("medium")
        expect(byIdentifier("TEST-4")?.priority).toBe("low")
        expect(byIdentifier("TEST-5")?.priority).toBe("no-priority")
      })
    )

    it.effect("includes assignee name when assigned", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Jane Doe" })
        const issues = [makeIssue({ assignee: "person-1" as Ref<Person> })]
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues, statuses, persons: [person] })

        const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(assertAt(result, 0).assignee).toBe("Jane Doe")
      })
    )

    it.effect("projects attached labels for every issue and uses an empty array when none are attached", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const labelledIssue = makeIssue({ _id: docRef<HulyIssue>("issue-labelled"), identifier: "TEST-1" })
        const plainIssue = makeIssue({ _id: docRef<HulyIssue>("issue-plain"), identifier: "TEST-2" })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const tagReferences = [
          makeTagReference({
            _id: docRef<TagReference>("tag-ref-bug"),
            space: core.space.Workspace,
            attachedTo: labelledIssue._id,
            title: "Bug",
            color: 4
          })
        ]
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [labelledIssue, plainIssue],
          statuses,
          tagReferences
        })

        const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.find((issue) => issue.identifier === "TEST-1")?.labels).toEqual([{ title: "Bug", color: 4 }])
        expect(result.find((issue) => issue.identifier === "TEST-2")?.labels).toEqual([])
      })
    )

    it.effect("filters by attached label title case-insensitively before applying the issue query limit", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const matchingIssue = makeIssue({ _id: docRef<HulyIssue>("issue-match"), identifier: "TEST-7" })
        const otherIssue = makeIssue({ _id: docRef<HulyIssue>("issue-other"), identifier: "TEST-8" })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [otherIssue, matchingIssue],
          statuses,
          tagReferences: [
            makeTagReference({
              attachedTo: matchingIssue._id,
              space: core.space.Workspace,
              title: "Needs Review",
              color: 6
            }),
            makeTagReference({
              _id: docRef<TagReference>("tag-ref-other"),
              attachedTo: otherIssue._id,
              title: "Backend",
              color: 2
            })
          ],
          captureIssueQuery: captureQuery
        })

        const result = yield* listIssues({ project: projectIdentifier("TEST"), label: "needs review", limit: 1 }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.map((issue) => issue.identifier)).toEqual(["TEST-7"])
        expect(result[0]?.labels).toEqual([{ title: "Needs Review", color: 6 }])
        expect(captureQuery.query?._id).toEqual({ $in: [matchingIssue._id] })
        expect(captureQuery.options?.limit).toBe(1)
      })
    )

    it.effect("ignores foreign project labels and their malformed metadata", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const ownIssue = makeIssue()
        const foreignIssue = makeIssue({
          _id: docRef<HulyIssue>("foreign-issue"),
          space: docRef<HulyProject>("foreign-project"),
          identifier: "OTHER-1"
        })
        const malformed = makeTagReference({ attachedTo: foreignIssue._id, space: core.space.Workspace, title: "Bug" })
        Reflect.deleteProperty(malformed, "title")
        const diagnostics = yield* makeDiagnosticsScope
        const result = yield* listIssues({ project: projectIdentifier("TEST"), label: "Bug" }).pipe(
          Effect.provide(
            createTestLayerWithMocks({
              projects: [project],
              issues: [ownIssue, foreignIssue],
              tagReferences: [malformed]
            })
          ),
          Effect.provideService(Diagnostics, diagnostics.service)
        )
        expect(result).toEqual([])
        expect(yield* diagnostics.drainWarnings).toEqual([])
      })
    )

    it.effect("returns no issues when no usable attachment has the requested label title", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue()
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          tagReferences: [makeTagReference({ attachedTo: issue._id, title: "Backend", color: 2 })],
          captureIssueQuery: captureQuery
        })

        const result = yield* listIssues({ project: projectIdentifier("TEST"), label: "Frontend" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result).toEqual([])
        expect(captureQuery.query).toEqual({ space: project._id })
      })
    )

    it.effect("filters by milestone ID before the issue limit and projects its stable reference", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const milestone = makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1"))
        const issue = makeIssue({ milestone: milestone._id })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          milestones: [milestone],
          captureIssueQuery: captureQuery
        })

        const result = yield* listIssues({
          project: projectIdentifier("TEST"),
          milestone: milestoneIdentifier("milestone-1"),
          limit: 1
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureQuery.query?.milestone).toBe("milestone-1")
        expect(captureQuery.options?.limit).toBe(1)
        expect(result[0]?.milestone).toEqual({ id: "milestone-1", label: "Sprint 1" })
      })
    )

    it.effect("resolves an exact milestone label after trimming and case normalization", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const milestone = makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1"))
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [makeIssue({ milestone: milestone._id })],
          statuses,
          milestones: [milestone],
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), milestone: milestoneIdentifier("  sprint 1  ") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.milestone).toBe("milestone-1")
      })
    )

    it.effect("batch-resolves unique milestone references for listed issues", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const milestone = makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1"))
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureMilestoneQueries: Array<unknown> = []
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [
            makeIssue({ _id: docRef<HulyIssue>("issue-1"), identifier: "TEST-1", milestone: milestone._id }),
            makeIssue({ _id: docRef<HulyIssue>("issue-2"), identifier: "TEST-2", milestone: milestone._id })
          ],
          statuses,
          milestones: [milestone],
          captureMilestoneQueries
        })

        const result = yield* listIssues({ project: projectIdentifier("TEST") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.map((issue) => issue.milestone)).toEqual([
          { id: "milestone-1", label: "Sprint 1" },
          { id: "milestone-1", label: "Sprint 1" }
        ])
        expect(captureMilestoneQueries).toHaveLength(1)
        expect(queryField(captureMilestoneQueries[0], "_id")).toEqual({ $in: [milestone._id] })
      })
    )

    it.effect("rejects missing and ambiguous milestone locators with typed errors", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const milestones = [
          makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1")),
          makeMilestone(project, milestoneId("milestone-2"), milestoneLabel("sprint 1"))
        ]
        const testLayer = createTestLayerWithMocks({ projects: [project], statuses, milestones })

        const missing = yield* Effect.flip(
          listIssues({ project: projectIdentifier("TEST"), milestone: milestoneIdentifier("Missing") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )
        const ambiguous = yield* Effect.flip(
          listIssues({ project: projectIdentifier("TEST"), milestone: milestoneIdentifier("SPRINT 1") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(missing._tag).toBe("MilestoneNotFoundError")
        expect(ambiguous._tag).toBe("MilestoneIdentifierAmbiguousError")
        if (ambiguous._tag === "MilestoneIdentifierAmbiguousError") {
          expect(ambiguous.candidates).toEqual([
            { id: "milestone-1", label: "Sprint 1" },
            { id: "milestone-2", label: "sprint 1" }
          ])
        }
      })
    )

    it.effect("fails with a typed connection error when milestone filter metadata is malformed", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const malformedMilestone = Object.assign(
          makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1")),
          { label: "" }
        )
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const testLayer = createTestLayerWithMocks({ projects: [project], statuses, milestones: [malformedMilestone] })

        const error = yield* Effect.flip(
          listIssues({ project: projectIdentifier("TEST"), milestone: milestoneIdentifier("Sprint 1") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("HulyDataInvalidError")
      })
    )
  })

  describe("error handling", () => {
    it.effect("returns ProjectNotFoundError when project doesn't exist", () =>
      Effect.gen(function* () {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [], statuses: [] })

        const error = yield* Effect.flip(
          listIssues({ project: projectIdentifier("NONEXISTENT") }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      })
    )

    it.effect("returns InvalidStatusError for unknown status name", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

        const error = yield* Effect.flip(
          listIssues({ project: projectIdentifier("TEST"), status: statusName("InvalidStatus") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("InvalidStatusError")
        expect((error as InvalidStatusError).status).toBe("InvalidStatus")
      })
    )
  })

  describe("status filtering", () => {
    it.effect("filters by exact status name (case insensitive)", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })
        const todoStatus = makeStatus({ _id: "status-todo" as Ref<Status>, name: "Todo" })
        const statuses = [inProgressStatus, todoStatus]
        const issues = [makeIssue({ status: "status-progress" as Ref<Status> })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues,
          statuses,
          captureIssueQuery: captureQuery
        })

        // "in progress" (lowercase) should match "In Progress" status
        yield* listIssues({ project: projectIdentifier("TEST"), status: statusName("in progress") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.status).toBe("status-progress")
      })
    )

    it.effect("status 'open' resolves an exact status name, not a category alias", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [
          makeStatus({ _id: "status-open" as Ref<Status>, name: "Open", category: task.statusCategory.Active }),
          makeStatus({ _id: "status-done" as Ref<Status>, name: "Done", category: task.statusCategory.Won }),
          makeStatus({ _id: "status-canceled" as Ref<Status>, name: "Canceled", category: task.statusCategory.Lost })
        ]
        const issues = [makeIssue({ status: "status-open" as Ref<Status> })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues,
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), status: statusName("open") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.status).toBe("status-open")
      })
    )
  })

  describe("assignee filtering", () => {
    it.effect("filters by assignee email", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const person = makePerson({ _id: "person-1" as Ref<Person> })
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

    it.effect("maps an absent assignee resolution to empty list results", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses,
          persons: [],
          channels: []
        })

        const result = yield* listIssues({
          project: projectIdentifier("TEST"),
          assignee: email("nonexistent@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result).toHaveLength(0)
      })
    )

    it.effect("filters by an exact agent UserProfile title using its linked Person", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const person = makePerson({ _id: docRef<Person>("person-agent"), name: "Coding Agent" })
        const issue = makeIssue({ assignee: person._id })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureQuery: MockConfig["captureIssueQuery"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          persons: [person],
          userProfiles: [makeUserProfile(person, "Codex")],
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), assignee: personName("Codex") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.query?.assignee).toBe("person-agent")
      })
    )
  })

  describe("limit handling", () => {
    it.effect("uses default limit of 50", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST") }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureQuery.options?.limit).toBe(50)
      })
    )

    it.effect("enforces max limit of 200", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), limit: 200 }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.options?.limit).toBe(200)
      })
    )

    it.effect("uses provided limit when under max", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST"), limit: 25 }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureQuery.options?.limit).toBe(25)
      })
    )
  })

  describe("sorting", () => {
    it.effect("sorts by modifiedOn descending", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureQuery: MockConfig["captureIssueQuery"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses,
          captureIssueQuery: captureQuery
        })

        yield* listIssues({ project: projectIdentifier("TEST") }).pipe(Effect.provide(testLayer), withDiagnostics)

        // SortingOrder.Descending = -1
        expect(assertExists(captureQuery.options?.sort as Record<string, number> | undefined).modifiedOn).toBe(-1)
      })
    )
  })
})

describe("getIssue", () => {
  describe("basic functionality", () => {
    it.effect("returns issue with full identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({
          identifier: "TEST-1",
          title: "Test Issue",
          number: 1,
          modifiedOn: 1000,
          createdOn: 500
        })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-1")
        expect(result.issueId).toBe("issue-1")
        expect(result.title).toBe("Test Issue")
        expect(result.status).toBe("Open")
        expect(result.project).toBe("TEST")
      })
    )

    it.effect("returns issue with numeric identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "HULY" })
        const issue = makeIssue({ identifier: "HULY-123", title: "Numeric Lookup Issue", number: 123 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({ project: projectIdentifier("HULY"), identifier: issueIdentifier("123") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.identifier).toBe("HULY-123")
        expect(result.title).toBe("Numeric Lookup Issue")
      })
    )

    it.effect("returns issue with lowercase identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-5", number: 5 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("test-5")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-5")
      })
    )

    for (const state of ["assigned", "absent", "undefined", "deleted", "malformed"]) {
      it.effect(`projects component metadata for ${state} reference`, () =>
        Effect.gen(function* () {
          const project = makeProject()
          const component: HulyComponent = {
            _id: docRef<HulyComponent>("component-1"),
            _class: tracker.class.Component,
            space: project._id,
            label: state === "malformed" ? "" : "Backend",
            description: "",
            lead: null,
            comments: 0,
            modifiedBy: corePersonId("user-1"),
            modifiedOn: 0,
            createdBy: corePersonId("user-1"),
            createdOn: 0
          }
          const issue = makeIssue({ component: state === "absent" ? null : component._id })
          if (state === "undefined") Reflect.deleteProperty(issue, "component")
          const diagnostics = yield* makeDiagnosticsScope
          const result = yield* getIssue({
            project: projectIdentifier("TEST"),
            identifier: issueIdentifier("TEST-1")
          }).pipe(
            Effect.provide(
              createTestLayerWithMocks({
                projects: [project],
                issues: [issue],
                components: state === "deleted" ? [] : [component]
              })
            ),
            Effect.provideService(Diagnostics, diagnostics.service)
          )
          expect(result.component).toEqual(state === "assigned" ? { id: "component-1", label: "Backend" } : undefined)
          expect(Object.hasOwn(result, "component")).toBe(state === "assigned")
          const warnings = yield* diagnostics.drainWarnings
          expect(warnings.filter((warning) => warning.code === "issue_component_metadata_degraded")).toHaveLength(
            state === "deleted" || state === "malformed" ? 1 : 0
          )
        })
      )
    }

    it.effect("projects the assigned milestone on a full issue", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const milestone = makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1"))
        const issue = makeIssue({ milestone: milestone._id })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          milestones: [milestone]
        })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.milestone).toEqual({ id: "milestone-1", label: "Sprint 1" })
      })
    )

    it.effect("omits an unresolved milestone reference and emits one bounded warning", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue({ milestone: docRef<HulyMilestone>("deleted-milestone") })
        const statuses = [
          makeStatus({ _id: docRef<Status>("status-open"), name: "Open", category: task.statusCategory.Active })
        ]
        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })
        const diagnostics = yield* makeDiagnosticsScope

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), Effect.provideService(Diagnostics, diagnostics.service))
        const warnings = yield* diagnostics.drainWarnings

        expect(result.milestone).toBeUndefined()
        const milestoneWarnings = warnings.filter((warning) => warning.code === "issue_milestone_metadata_degraded")
        expect(milestoneWarnings).toHaveLength(1)
        expect(milestoneWarnings[0]?.message).toContain("1 unresolved milestone reference")
      })
    )

    it.effect("omits malformed milestone metadata and emits one bounded warning", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const malformedMilestone = Object.assign(
          makeMilestone(project, milestoneId("milestone-1"), milestoneLabel("Sprint 1")),
          { label: "" }
        )
        const issue = makeIssue({ milestone: malformedMilestone._id })
        const statuses = [
          makeStatus({ _id: docRef<Status>("status-open"), name: "Open", category: task.statusCategory.Active })
        ]
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          milestones: [malformedMilestone]
        })
        const diagnostics = yield* makeDiagnosticsScope

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), Effect.provideService(Diagnostics, diagnostics.service))
        const warnings = yield* diagnostics.drainWarnings

        expect(result.milestone).toBeUndefined()
        expect(warnings.filter((warning) => warning.code === "issue_milestone_metadata_degraded")).toHaveLength(1)
      })
    )

    it.effect("fetches markdown description", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue({ identifier: "TEST-1", description: "markup-id-123" as MarkupBlobRef })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          markupContent: { "markup-id-123": "# Hello World\n\nThis is markdown content." }
        })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.description).toBe("# Hello World\n\nThis is markdown content.")
      })
    )

    it.effect("includes assignee name when assigned", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Jane Developer" })
        const issue = makeIssue({ identifier: "TEST-1", assignee: "person-1" as Ref<Person> })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          persons: [person]
        })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.assignee).toBe("Jane Developer")
        expect(result.assigneeRef?.id).toBe("person-1")
        expect(result.assigneeRef?.name).toBe("Jane Developer")
      })
    )

    it.effect("transforms priority correctly", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue({ identifier: "TEST-1", priority: IssuePriority.High })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.priority).toBe("high")
      })
    )

    it.effect("returns undefined description when not set", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue({ identifier: "TEST-1", description: null })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.description).toBeUndefined()
      })
    )

    it.effect("returns deterministic labels for duplicate and partially populated backend references", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue()
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const missingTitle = makeTagReference({
          _id: docRef<TagReference>("tag-ref-missing-title"),
          attachedTo: issue._id
        })
        Reflect.deleteProperty(missingTitle, "title")
        const duplicateWithInvalidColor = makeTagReference({
          _id: docRef<TagReference>("tag-ref-a-invalid-color"),
          attachedTo: issue._id,
          title: "Bug"
        })
        Reflect.set(duplicateWithInvalidColor, "color", 99)
        const partialWithInvalidColor = makeTagReference({
          _id: docRef<TagReference>("tag-ref-invalid-color"),
          attachedTo: issue._id,
          title: "Accessibility"
        })
        Reflect.set(partialWithInvalidColor, "color", 99)
        const absentOptionalColor = makeTagReference({
          _id: docRef<TagReference>("tag-ref-no-color"),
          attachedTo: issue._id,
          title: "No Color"
        })
        Reflect.deleteProperty(absentOptionalColor, "color")
        const malformedReference = makeTagReference({
          _id: docRef<TagReference>("tag-ref-malformed"),
          attachedTo: issue._id,
          title: "Should not appear",
          color: 1
        })
        Reflect.deleteProperty(malformedReference, "_id")
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          tagReferences: [
            makeTagReference({
              _id: docRef<TagReference>("tag-ref-z-valid-color"),
              space: core.space.Workspace,
              attachedTo: issue._id,
              title: "bug",
              color: 8
            }),
            missingTitle,
            duplicateWithInvalidColor,
            partialWithInvalidColor,
            absentOptionalColor,
            malformedReference
          ]
        })
        const diagnostics = yield* makeDiagnosticsScope

        const result = yield* getIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), Effect.provideService(Diagnostics, diagnostics.service))
        const warnings = yield* diagnostics.drainWarnings

        expect(result.labels).toEqual([{ title: "Accessibility" }, { title: "bug", color: 8 }, { title: "No Color" }])
        const labelWarning = warnings.find((warning) => warning.code === "issue_label_metadata_degraded")
        expect(labelWarning).toBeDefined()
        expect(labelWarning?.message).toContain("1 malformed attachment")
        expect(labelWarning?.message).toContain("1 missing or malformed title")
        expect(labelWarning?.message).toContain("2 invalid color(s)")
      })
    )
  })

  describe("error handling", () => {
    it.effect("returns ProjectNotFoundError when project doesn't exist", () =>
      Effect.gen(function* () {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [], statuses: [] })

        const error = yield* Effect.flip(
          getIssue({ project: projectIdentifier("NONEXISTENT"), identifier: issueIdentifier("1") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      })
    )

    it.effect("returns IssueNotFoundError when issue doesn't exist", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

        const error = yield* Effect.flip(
          getIssue({ project: projectIdentifier("TEST"), identifier: issueIdentifier("TEST-999") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("IssueNotFoundError")
        expect((error as IssueNotFoundError).identifier).toBe("TEST-999")
        expect((error as IssueNotFoundError).project).toBe("TEST")
      })
    )

    it.effect("returns IssueNotFoundError with helpful message", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

        const error = yield* Effect.flip(
          getIssue({ project: projectIdentifier("TEST"), identifier: issueIdentifier("42") }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error.message).toContain("42")
        expect(error.message).toContain("TEST")
      })
    )
  })

  describe("identifier parsing", () => {
    it.effect("handles prefixed identifier HULY-123", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "HULY" })
        const issue = makeIssue({ identifier: "HULY-123", number: 123 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({
          project: projectIdentifier("HULY"),
          identifier: issueIdentifier("HULY-123")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("HULY-123")
      })
    )

    it.effect("handles just number 123", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "PROJ" })
        const issue = makeIssue({ identifier: "PROJ-42", number: 42 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses })

        const result = yield* getIssue({ project: projectIdentifier("PROJ"), identifier: issueIdentifier("42") }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.identifier).toBe("PROJ-42")
      })
    )
  })
})

describe("createIssue", () => {
  describe("basic functionality", () => {
    it.effect("creates issue with minimal parameters", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 5 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          updateDocResult: { object: { sequence: 6 } }
        })

        const result = yield* createIssue({ project: projectIdentifier("TEST"), title: "New Issue" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(result.identifier).toBe("TEST-6")
        expect(captureAddCollection.attributes?.title).toBe("New Issue")
      })
    )

    it.effect("creates issue with description", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          captureUploadMarkup,
          updateDocResult: { object: { sequence: 2 } }
        })

        const result = yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Issue with Description",
          description: "# Markdown\n\nThis is a description."
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-2")
        expect(captureUploadMarkup.format).toBe("markup")
        const nodes = capturedMarkupChildNodes(captureUploadMarkup.markup)
        expect(nodes).toContainEqual({ type: "text", text: "Markdown", marks: [] })
        expect(nodes).toContainEqual({ type: "text", text: "This is a description.", marks: [] })
        expect(captureAddCollection.attributes?.description).toBe("markup-ref-123")
      })
    )

    it.effect("creates issue descriptions with native references for current-workspace Huly browse links", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          captureUploadMarkup,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Native reference issue",
          description:
            "See [TEST-1](https://test.invalid/browse?workspace=test&_class=tracker%3Aclass%3AIssue&_id=issue-1&label=TEST-1)."
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUploadMarkup.format).toBe("markup")
        const reference = capturedMarkupReferenceNodes(captureUploadMarkup.markup)[0]
        expect(reference).toMatchObject({
          type: "reference",
          attrs: { id: "issue-1", objectclass: "tracker:class:Issue", label: "TEST-1" }
        })
        expect(Object.hasOwn(reference ?? {}, "content")).toBe(false)
        expect(captureAddCollection.attributes?.description).toBe("markup-ref-123")
      })
    )

    it.effect("keeps external links and other-workspace Huly browse links as normal issue description links", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureUploadMarkup,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Plain link issue",
          description:
            "[external](https://example.com) [other](https://test.invalid/browse?workspace=other&_class=tracker%3Aclass%3AIssue&_id=issue-1&label=TEST-1)"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        const nodes = capturedMarkupChildNodes(captureUploadMarkup.markup)
        expect(nodes.some((node) => node.type === "reference")).toBe(false)
        const linkMarks = nodes.filter((node) => node.type === "text").flatMap((node) => node.marks ?? [])
        expect(linkMarks).toContainEqual({ type: "link", attrs: { href: "https://example.com" } })
        expect(linkMarks).toContainEqual({
          type: "link",
          attrs: {
            href: "https://test.invalid/browse?workspace=other&_class=tracker%3Aclass%3AIssue&_id=issue-1&label=TEST-1"
          }
        })
      })
    )

    it.effect("fails malformed current-workspace Huly browse links before issue description writes", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}
        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          captureUploadMarkup,
          captureUpdateDoc,
          updateDocResult: { object: { sequence: 2 } }
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Broken reference issue",
            description: "[bad](https://test.invalid/browse?workspace=test&_id=issue-1)"
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("IssueReferenceError")
        if (error._tag === "IssueReferenceError") {
          expect(error.reason).toBe(
            "malformed Huly native reference links in description: 'reference missing objectclass, label'"
          )
        }
        expect(captureUploadMarkup.markup).toBeUndefined()
        expect(captureAddCollection.attributes).toBeUndefined()
        expect(captureUpdateDoc.operations).toBeUndefined()
      })
    )

    it.effect("creates issue with priority", () =>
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

        yield* createIssue({ project: projectIdentifier("TEST"), title: "High Priority Issue", priority: "high" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        // IssuePriority.High = 2
        expect(captureAddCollection.attributes?.priority).toBe(2)
      })
    )

    it.effect("creates issue with assignee by email", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "John Doe" })
        const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "john@example.com" })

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
          title: "Assigned Issue",
          assignee: email("john@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-1")
      })
    )

    it.effect("creates an issue assigned through an exact agent UserProfile title", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const person = makePerson({ _id: docRef<Person>("person-agent"), name: "Coding Agent" })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [person],
          userProfiles: [makeUserProfile(person, "Codex")],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Agent work",
          assignee: personName("Codex")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-agent")
      })
    )

    it.effect("deduplicates exact email and profile representations of one Person", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const person = makePerson({ _id: docRef<Person>("person-agent"), name: "Coding Agent" })
        const identifier = "agent@example.com"
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [person],
          socialIdentities: [makeSocialIdentity(person, identifier)],
          userProfiles: [makeUserProfile(person, identifier)],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Converged identity",
          assignee: email(identifier)
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-agent")
      })
    )

    it.effect("deduplicates multiple exact profiles linked to one Person", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const person = makePerson({ _id: docRef<Person>("person-agent"), name: "Coding Agent" })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [person],
          userProfiles: [
            makeUserProfile(person, "Codex", "profile-primary"),
            makeUserProfile(person, "Codex", "profile-alias")
          ],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Profile aliases",
          assignee: personName("Codex")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-agent")
      })
    )

    it.effect("rejects an exact email shared by distinct Persons with actionable guidance", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const sharedEmail = "shared@example.com"
        const firstPerson = makePerson({ _id: docRef<Person>("person-first"), name: "First Person" })
        const secondPerson = makePerson({ _id: docRef<Person>("person-second"), name: "Second Person" })
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [firstPerson, secondPerson],
          channels: [
            makeChannel({ _id: docRef<Channel>("channel-first"), attachedTo: firstPerson._id, value: sharedEmail }),
            makeChannel({ _id: docRef<Channel>("channel-second"), attachedTo: secondPerson._id, value: sharedEmail })
          ]
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Ambiguous exact email",
            assignee: email(sharedEmail)
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("PersonIdentifierAmbiguousError")
        expect(error.message).toBe(
          "Person identifier 'shared@example.com' matched 2 people; use a unique Person display name or email address instead"
        )
      })
    )

    it.effect("rejects distinct Persons matching the same exact assignee identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const namedPerson = makePerson({ _id: docRef<Person>("person-named"), name: "Codex" })
        const profilePerson = makePerson({ _id: docRef<Person>("person-profile"), name: "Agent Account" })
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [namedPerson, profilePerson],
          userProfiles: [makeUserProfile(profilePerson, "Codex")]
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Ambiguous exact identity",
            assignee: personName("Codex")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("PersonIdentifierAmbiguousError")
        expect(error.message).toContain("matched 2 people")
      })
    )

    it.effect("prefers a short exact profile title over all fuzzy Person matches", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const agent = makePerson({ _id: docRef<Person>("person-agent"), name: "Robot" })
        const fuzzyPeople = [
          makePerson({ _id: docRef<Person>("person-alice"), name: "Alice" }),
          makePerson({ _id: docRef<Person>("person-zane"), name: "Zane" })
        ]
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [agent, ...fuzzyPeople],
          userProfiles: [makeUserProfile(agent, "a"), makeUserProfile(assertAt(fuzzyPeople, 0), "agent-a")],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Exact precedence",
          assignee: personName("a")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-agent")
      })
    )

    it.effect("retains one-person substring fallback when no exact candidate exists", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const person = makePerson({ _id: docRef<Person>("person-jane"), name: "Jane Developer" })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [person],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Fuzzy fallback",
          assignee: personName("Jane")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-jane")
      })
    )

    it.effect("rejects multiple distinct substring candidates instead of selecting by row order", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const people = [
          makePerson({ _id: docRef<Person>("person-one"), name: "Jane Developer" }),
          makePerson({ _id: docRef<Person>("person-two"), name: "Jane Operator" })
        ]
        const testLayer = createTestLayerWithMocks({ projects: [project], persons: people })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Ambiguous fuzzy identity",
            assignee: personName("Jane")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("PersonIdentifierAmbiguousError")
        expect(error.message).toContain("matched 2 people")
      })
    )

    it.effect("resolves an email-shaped exact Person name without email records", () =>
      Effect.gen(function* () {
        const project = makeProject({ sequence: 1 })
        const person = makePerson({ _id: docRef<Person>("person-email-name"), name: "agent@example.com" })
        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          persons: [person],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Email-shaped name",
          assignee: email("agent@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-email-name")
      })
    )

    it.effect("creates issue with specific status", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const todoStatus = makeStatus({ _id: "status-todo" as Ref<Status>, name: "Todo" })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [todoStatus, inProgressStatus],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "In Progress Issue",
          status: statusName("In Progress")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.status).toBe("status-progress")
      })
    )

    it.effect("uses project default status when not specified", () =>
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

        yield* createIssue({ project: projectIdentifier("TEST"), title: "Default Status Issue" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureAddCollection.attributes?.status).toBe("status-default")
      })
    )

    it.effect("calculates rank for new issue based on highest-ranked existing issue", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const lowRankedIssue = makeIssue({ identifier: "TEST-1", number: 1, rank: "0|aaaaaa:" })
        const highRankedIssue = makeIssue({ identifier: "TEST-2", number: 2, rank: "0|hzzzzz:" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [lowRankedIssue, highRankedIssue],
          statuses: [],
          captureAddCollection,
          updateDocResult: { object: { sequence: 3 } }
        })

        yield* createIssue({ project: projectIdentifier("TEST"), title: "Ranked Issue" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        const newRank = captureAddCollection.attributes?.rank as string
        expect(newRank).toBeDefined()
        expect(typeof newRank).toBe("string")
        // Rank must be greater than the highest existing rank (not the lowest)
        expect(newRank > highRankedIssue.rank).toBe(true)
        expect(newRank > lowRankedIssue.rank).toBe(true)
      })
    )

    it.effect("maps priority strings correctly", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 0 })

        const priorities: Array<{ input: "urgent" | "high" | "medium" | "low" | "no-priority"; expected: number }> = [
          { input: "urgent", expected: 1 }, // IssuePriority.Urgent
          { input: "high", expected: 2 }, // IssuePriority.High
          { input: "medium", expected: 3 }, // IssuePriority.Medium
          { input: "low", expected: 4 }, // IssuePriority.Low
          { input: "no-priority", expected: 0 } // IssuePriority.NoPriority
        ]

        for (const { expected, input } of priorities) {
          const captureAddCollection: MockConfig["captureAddCollection"] = {}

          const testLayer = createTestLayerWithMocks({
            projects: [project],
            issues: [],
            statuses: [],
            captureAddCollection,
            updateDocResult: { object: { sequence: 1 } }
          })

          yield* createIssue({ project: projectIdentifier("TEST"), title: `Priority ${input}`, priority: input }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )

          expect(captureAddCollection.attributes?.priority).toBe(expected)
        }
      })
    )
  })

  describe("error handling", () => {
    it.effect("returns ProjectNotFoundError when project doesn't exist", () =>
      Effect.gen(function* () {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [], statuses: [] })

        const error = yield* Effect.flip(
          createIssue({ project: projectIdentifier("NONEXISTENT"), title: "Test Issue" }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      })
    )

    it.effect("returns InvalidStatusError for unknown status", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const todoStatus = makeStatus({ _id: "status-todo" as Ref<Status>, name: "Todo" })

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses: [todoStatus] })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Test Issue",
            status: statusName("InvalidStatus")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("InvalidStatusError")
        expect((error as InvalidStatusError).status).toBe("InvalidStatus")
      })
    )

    it.effect("maps an absent assignee resolution to PersonNotFoundError on create", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          persons: [],
          channels: []
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Test Issue",
            assignee: email("nonexistent@example.com")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("PersonNotFoundError")
        expect((error as PersonNotFoundError).identifier).toBe("nonexistent@example.com")
      })
    )

    it.effect("PersonNotFoundError has helpful message", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          persons: [],
          channels: []
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Test Issue",
            assignee: email("jane@example.com")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error.message).toContain("jane@example.com")
      })
    )
  })

  describe("status resolution", () => {
    it.effect("matches status case-insensitively", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [inProgressStatus],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Test Issue",
          status: statusName("in progress") // lowercase
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.status).toBe("status-progress")
      })
    )

    it.effect("matches status with hyphens (in-progress -> In Progress)", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [inProgressStatus],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Test Issue",
          status: statusName("in-progress")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.status).toBe("status-progress")
      })
    )

    it.effect("matches status with underscores (IN_PROGRESS -> In Progress)", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [inProgressStatus],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Test Issue",
          status: statusName("IN_PROGRESS")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.status).toBe("status-progress")
      })
    )

    it.effect("matches camelCase status (InProgress -> In Progress)", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [inProgressStatus],
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Test Issue",
          status: statusName("InProgress")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.status).toBe("status-progress")
      })
    )
  })

  describe("sub-issue creation", () => {
    it.effect("creates sub-issue with parent reference", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 5 })
        const parentIssue = makeIssue({
          _id: "parent-1" as Ref<HulyIssue>,
          identifier: "TEST-1",
          title: "Parent Issue",
          number: 1,
          parents: []
        })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [parentIssue],
          statuses: [],
          captureAddCollection,
          updateDocResult: { object: { sequence: 6 } }
        })

        const result = yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Child Issue",
          parentIssue: issueIdentifier("TEST-1")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-6")
        expect(captureAddCollection.attachedTo).toBe("parent-1")
        expect(captureAddCollection.attachedToClass).toBe(tracker.class.Issue)
        expect(captureAddCollection.collection).toBe("subIssues")
        const parents = captureAddCollection.attributes?.parents as Array<{
          parentId: string
          identifier: string
          parentTitle: string
        }>
        expect(parents).toHaveLength(1)
        expect(assertAt(parents, 0).parentId).toBe("parent-1")
        expect(assertAt(parents, 0).identifier).toBe("TEST-1")
        expect(assertAt(parents, 0).parentTitle).toBe("Parent Issue")
      })
    )

    it.effect("creates top-level issue when no parentIssue specified", () =>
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

        yield* createIssue({ project: projectIdentifier("TEST"), title: "Top Level Issue" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureAddCollection.attachedTo).toBe(tracker.ids.NoParent)
        expect(captureAddCollection.attachedToClass).toBe(tracker.class.Issue)
        expect(captureAddCollection.collection).toBe("subIssues")
        expect(captureAddCollection.attributes?.parents).toEqual([])
      })
    )

    it.effect("builds parents chain from grandparent", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 10 })
        const grandparentInfo: IssueParentInfo = {
          parentId: "grandparent-1" as Ref<HulyIssue>,
          identifier: "TEST-1",
          parentTitle: "Grandparent",
          space: "project-1" as Ref<Space>
        }
        const parentIssue = makeIssue({
          _id: "parent-2" as Ref<HulyIssue>,
          identifier: "TEST-5",
          title: "Parent Issue",
          number: 5,
          parents: [grandparentInfo]
        })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [parentIssue],
          statuses: [],
          captureAddCollection,
          updateDocResult: { object: { sequence: 11 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Grandchild Issue",
          parentIssue: issueIdentifier("TEST-5")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        const parents = captureAddCollection.attributes?.parents as Array<{
          parentId: string
          identifier: string
          parentTitle: string
        }>
        expect(parents).toHaveLength(2)
        expect(assertAt(parents, 0).parentId).toBe("parent-2")
        expect(assertAt(parents, 0).identifier).toBe("TEST-5")
        expect(assertAt(parents, 0).parentTitle).toBe("Parent Issue")
        expect(assertAt(parents, 1).parentId).toBe("grandparent-1")
        expect(assertAt(parents, 1).identifier).toBe("TEST-1")
      })
    )

    it.effect("returns IssueNotFoundError when parent doesn't exist", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          updateDocResult: { object: { sequence: 2 } }
        })

        const error = yield* Effect.flip(
          createIssue({
            project: projectIdentifier("TEST"),
            title: "Orphan Issue",
            parentIssue: issueIdentifier("TEST-999")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("IssueNotFoundError")
        expect((error as IssueNotFoundError).identifier).toBe("TEST-999")
      })
    )
  })

  describe("assignee resolution", () => {
    it.effect("resolves assignee by name when email not found", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })
        const person = makePerson({ _id: "person-2" as Ref<Person>, name: "Jane Developer" })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          persons: [person],
          channels: [], // No email channels
          captureAddCollection,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Test Issue",
          assignee: email("Jane Developer")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureAddCollection.attributes?.assignee).toBe("person-2")
      })
    )
  })

  describe("description handling", () => {
    it.effect("skips upload for empty description", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          captureUploadMarkup,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({ project: projectIdentifier("TEST"), title: "Issue without description" }).pipe(
          Effect.provide(testLayer),
          withDiagnostics
        )

        expect(captureUploadMarkup.markup).toBeUndefined()
        expect(captureAddCollection.attributes?.description).toBeNull()
      })
    )

    it.effect("skips upload for whitespace-only description", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST", sequence: 1 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureUploadMarkup: MockConfig["captureUploadMarkup"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [],
          statuses: [],
          captureAddCollection,
          captureUploadMarkup,
          updateDocResult: { object: { sequence: 2 } }
        })

        yield* createIssue({
          project: projectIdentifier("TEST"),
          title: "Issue with whitespace description",
          description: "   \n\t  "
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUploadMarkup.markup).toBeUndefined()
        expect(captureAddCollection.attributes?.description).toBeNull()
      })
    )
  })
})

describe("updateIssue", () => {
  describe("basic functionality", () => {
    it.effect("updates issue title", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", title: "Old Title", number: 1 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

        const result = yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          title: "New Title"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-1")
        expect(result.updated).toBe(true)
        expect(captureUpdateDoc.operations?.title).toBe("New Title")
      })
    )

    it.effect("updates issue priority", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", priority: IssuePriority.Low })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          priority: "urgent"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        // IssuePriority.Urgent = 1
        expect(captureUpdateDoc.operations?.priority).toBe(1)
      })
    )

    it.effect("updates issue status", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", status: "status-open" as Ref<Status> })
        const todoStatus = makeStatus({ _id: "status-todo" as Ref<Status>, name: "Todo" })
        const doneStatus = makeStatus({ _id: "status-done" as Ref<Status>, name: "Done" })
        const statuses = [todoStatus, doneStatus]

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

    it.effect("updates issue description", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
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

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          description: "# New Description\n\nUpdated content."
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUploadMarkup.format).toBe("markup")
        const nodes = capturedMarkupChildNodes(captureUploadMarkup.markup)
        expect(nodes).toContainEqual({ type: "text", text: "New Description", marks: [] })
        expect(nodes).toContainEqual({ type: "text", text: "Updated content.", marks: [] })
        expect(captureUpdateDoc.operations?.description).toBe("markup-ref-123")
      })
    )

    it.effect("uploads a new issue description with native references when none exists", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", description: null })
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

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          description:
            "See [TEST-1](https://test.invalid/browse?workspace=test&_class=tracker%3Aclass%3AIssue&_id=issue-1&label=TEST-1)."
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUploadMarkup.format).toBe("markup")
        const reference = capturedMarkupReferenceNodes(captureUploadMarkup.markup)[0]
        expect(reference).toMatchObject({
          type: "reference",
          attrs: { id: "issue-1", objectclass: "tracker:class:Issue", label: "TEST-1" }
        })
        expect(captureUpdateDoc.operations?.description).toBe("markup-ref-123")
      })
    )

    it.effect("fails malformed issue description links before update markup writes", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", description: null })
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

        const error = yield* Effect.flip(
          updateIssue({
            project: projectIdentifier("TEST"),
            identifier: issueIdentifier("TEST-1"),
            description: "[bad](https://test.invalid/browse?workspace=test&_id=issue-1)"
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("IssueReferenceError")
        expect(captureUploadMarkup.markup).toBeUndefined()
        expect(captureUpdateDoc.operations).toBeUndefined()
      })
    )

    it.effect("updates issue assignee", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", assignee: null })
        const person = makePerson({ _id: "person-1" as Ref<Person>, name: "Jane Doe" })
        const channel = makeChannel({ attachedTo: "person-1" as Ref<Doc>, value: "jane@example.com" })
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
          assignee: email("jane@example.com")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUpdateDoc.operations?.assignee).toBe("person-1")
      })
    )

    it.effect("updates an issue assignee through an exact agent UserProfile title", () =>
      Effect.gen(function* () {
        const project = makeProject()
        const issue = makeIssue({ identifier: "TEST-1", assignee: null })
        const person = makePerson({ _id: docRef<Person>("person-agent"), name: "Coding Agent" })
        const statuses = [makeStatus({ _id: docRef<Status>("status-open"), name: "Open" })]
        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}
        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          persons: [person],
          userProfiles: [makeUserProfile(person, "Codex")],
          captureUpdateDoc
        })

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          assignee: personName("Codex")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUpdateDoc.operations?.assignee).toBe("person-agent")
      })
    )

    it.effect("unassigns issue when assignee is null", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", assignee: "person-1" as Ref<Person> })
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

    it.effect("fails when no fields provided", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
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

    it.effect("updates multiple fields at once", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
        const doneStatus = makeStatus({ _id: "status-done" as Ref<Status>, name: "Done" })
        const statuses = [doneStatus]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          title: "Updated Title",
          priority: "high",
          status: statusName("Done")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUpdateDoc.operations?.title).toBe("Updated Title")
        expect(captureUpdateDoc.operations?.priority).toBe(2) // IssuePriority.High
        expect(captureUpdateDoc.operations?.status).toBe("status-done")
      })
    )

    it.effect("clears description when empty string provided", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", description: "markup-old" as MarkupBlobRef })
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

    it.effect("clears description when null provided", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", description: "markup-old" as MarkupBlobRef })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]
        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          description: null
        }).pipe(
          Effect.provide(
            createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })
          ),
          withDiagnostics
        )

        expect(captureUpdateDoc.operations?.description).toBeNull()
      })
    )
  })

  describe("identifier parsing", () => {
    it.effect("finds issue by full identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "HULY" })
        const issue = makeIssue({ identifier: "HULY-42", number: 42 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

        const result = yield* updateIssue({
          project: projectIdentifier("HULY"),
          identifier: issueIdentifier("HULY-42"),
          title: "Updated"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("HULY-42")
        expect(result.updated).toBe(true)
        expect(captureUpdateDoc.operations).toEqual({ title: "Updated" })
      })
    )

    it.effect("finds issue by numeric identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-99", number: 99 })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses, captureUpdateDoc })

        const result = yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("99"),
          title: "Updated"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-99")
      })
    )
  })

  describe("error handling", () => {
    it.effect("returns ProjectNotFoundError when project doesn't exist", () =>
      Effect.gen(function* () {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [], statuses: [] })

        const error = yield* Effect.flip(
          updateIssue({
            project: projectIdentifier("NONEXISTENT"),
            identifier: issueIdentifier("1"),
            title: "New Title"
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      })
    )

    it.effect("returns IssueNotFoundError when issue doesn't exist", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [], statuses })

        const error = yield* Effect.flip(
          updateIssue({
            project: projectIdentifier("TEST"),
            identifier: issueIdentifier("TEST-999"),
            title: "New Title"
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("IssueNotFoundError")
        expect((error as IssueNotFoundError).identifier).toBe("TEST-999")
        expect((error as IssueNotFoundError).project).toBe("TEST")
      })
    )

    it.effect("returns InvalidStatusError for unknown status", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
        const todoStatus = makeStatus({ _id: "status-todo" as Ref<Status>, name: "Todo" })

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [issue], statuses: [todoStatus] })

        const error = yield* Effect.flip(
          updateIssue({
            project: projectIdentifier("TEST"),
            identifier: issueIdentifier("TEST-1"),
            status: statusName("InvalidStatus")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("InvalidStatusError")
        expect((error as InvalidStatusError).status).toBe("InvalidStatus")
        expect((error as InvalidStatusError).project).toBe("TEST")
      })
    )

    it.effect("maps an absent assignee resolution to PersonNotFoundError on update", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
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
            assignee: email("nonexistent@example.com")
          }).pipe(Effect.provide(testLayer), withDiagnostics)
        )

        expect(error._tag).toBe("PersonNotFoundError")
        expect((error as PersonNotFoundError).identifier).toBe("nonexistent@example.com")
      })
    )
  })

  describe("status resolution", () => {
    it.effect("matches status case-insensitively", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
        const inProgressStatus = makeStatus({ _id: "status-progress" as Ref<Status>, name: "In Progress" })

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses: [inProgressStatus],
          captureUpdateDoc
        })

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          status: statusName("in progress") // lowercase
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUpdateDoc.operations?.status).toBe("status-progress")
      })
    )
  })

  describe("assignee resolution", () => {
    it.effect("resolves assignee by name when email not found", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1" })
        const person = makePerson({ _id: "person-2" as Ref<Person>, name: "Jane Developer" })
        const statuses = [makeStatus({ _id: "status-open" as Ref<Status>, name: "Open" })]

        const captureUpdateDoc: MockConfig["captureUpdateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          statuses,
          persons: [person],
          channels: [], // No email channels
          captureUpdateDoc
        })

        yield* updateIssue({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          assignee: email("Jane Developer")
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureUpdateDoc.operations?.assignee).toBe("person-2")
      })
    )
  })
})

describe("addLabel", () => {
  describe("basic functionality", () => {
    it.effect("adds a new label to an issue", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureCreateDoc: MockConfig["captureCreateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureAddCollection,
          captureCreateDoc
        })

        const result = yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "Bug"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-1")
        expect(result.labelAdded).toBe(true)
        // Should have created a new tag element
        expect(captureCreateDoc.attributes?.title).toBe("Bug")
        // Should have added the tag reference
        expect(captureAddCollection.class).toBe(tags.class.TagReference)
        expect(captureAddCollection.attributes?.title).toBe("Bug")
      })
    )

    it.effect("uses existing tag element when label already exists in project", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })
        const existingTag = makeTagElement({ _id: "tag-existing" as Ref<TagElement>, title: "Bug", color: 5 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}
        const captureCreateDoc: MockConfig["captureCreateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [existingTag],
          tagReferences: [],
          captureAddCollection,
          captureCreateDoc
        })

        const result = yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "Bug"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-1")
        expect(result.labelAdded).toBe(true)
        // Should NOT have created a new tag element
        expect(captureCreateDoc.attributes).toBeUndefined()
        // Should have added the tag reference with existing tag's color
        expect(captureAddCollection.attributes?.color).toBe(5)
        expect(captureAddCollection.attributes?.tag).toBe("tag-existing")
      })
    )

    it.effect("returns labelAdded=false when workspace label already attached (idempotent)", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })
        const existingTag = makeTagElement({ _id: "tag-existing" as Ref<TagElement>, title: "Bug" })
        const existingRef = makeTagReference({
          space: core.space.Workspace,
          attachedTo: "issue-1" as Ref<Doc>,
          attachedToClass: tracker.class.Issue,
          title: "Bug",
          tag: "tag-existing" as Ref<TagElement>
        })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [existingTag],
          tagReferences: [existingRef],
          captureAddCollection
        })

        const result = yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "Bug"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-1")
        expect(result.labelAdded).toBe(false)
        // Should NOT have called addCollection
        expect(captureAddCollection.attributes).toBeUndefined()
      })
    )

    it.effect("handles case-insensitive label matching for idempotency", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })
        const existingRef = makeTagReference({
          space: core.space.Workspace,
          attachedTo: "issue-1" as Ref<Doc>,
          attachedToClass: tracker.class.Issue,
          title: "Bug"
        })

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagReferences: [existingRef]
        })

        const result = yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "BUG" // uppercase
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.labelAdded).toBe(false)
      })
    )

    it.effect("uses provided color when creating new tag", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })

        const captureCreateDoc: MockConfig["captureCreateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureCreateDoc
        })

        yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "Feature",
          color: colorCode(7)
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureCreateDoc.attributes?.color).toBe(7)
      })
    )

    it.effect("uses default color 0 when not specified", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })

        const captureCreateDoc: MockConfig["captureCreateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureCreateDoc
        })

        yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "Enhancement"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureCreateDoc.attributes?.color).toBe(0)
      })
    )

    it.effect("trims whitespace from label name", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-1", number: 1 })

        const captureCreateDoc: MockConfig["captureCreateDoc"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureCreateDoc
        })

        yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("TEST-1"),
          label: "  Trimmed Label  "
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(captureCreateDoc.attributes?.title).toBe("Trimmed Label")
      })
    )
  })

  describe("identifier parsing", () => {
    it.effect("finds issue by full identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "HULY" })
        const issue = makeIssue({ identifier: "HULY-42", number: 42 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureAddCollection
        })

        const result = yield* addLabel({
          project: projectIdentifier("HULY"),
          identifier: issueIdentifier("HULY-42"),
          label: "Bug"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("HULY-42")
        expect(result.labelAdded).toBe(true)
        // Verify addCollection was called to create TagReference
        expect(captureAddCollection.attributes).toBeDefined()
        expect(captureAddCollection.attributes?.title).toBe("Bug")
      })
    )

    it.effect("finds issue by numeric identifier", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })
        const issue = makeIssue({ identifier: "TEST-99", number: 99 })

        const captureAddCollection: MockConfig["captureAddCollection"] = {}

        const testLayer = createTestLayerWithMocks({
          projects: [project],
          issues: [issue],
          tagElements: [],
          tagReferences: [],
          captureAddCollection
        })

        const result = yield* addLabel({
          project: projectIdentifier("TEST"),
          identifier: issueIdentifier("99"),
          label: "Bug"
        }).pipe(Effect.provide(testLayer), withDiagnostics)

        expect(result.identifier).toBe("TEST-99")
        expect(result.labelAdded).toBe(true)
      })
    )
  })

  describe("error handling", () => {
    it.effect("returns ProjectNotFoundError when project doesn't exist", () =>
      Effect.gen(function* () {
        const testLayer = createTestLayerWithMocks({ projects: [], issues: [] })

        const error = yield* Effect.flip(
          addLabel({ project: projectIdentifier("NONEXISTENT"), identifier: issueIdentifier("1"), label: "Bug" }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("ProjectNotFoundError")
        expect((error as ProjectNotFoundError).identifier).toBe("NONEXISTENT")
      })
    )

    it.effect("returns IssueNotFoundError when issue doesn't exist", () =>
      Effect.gen(function* () {
        const project = makeProject({ identifier: "TEST" })

        const testLayer = createTestLayerWithMocks({ projects: [project], issues: [] })

        const error = yield* Effect.flip(
          addLabel({ project: projectIdentifier("TEST"), identifier: issueIdentifier("TEST-999"), label: "Bug" }).pipe(
            Effect.provide(testLayer),
            withDiagnostics
          )
        )

        expect(error._tag).toBe("IssueNotFoundError")
        expect((error as IssueNotFoundError).identifier).toBe("TEST-999")
        expect((error as IssueNotFoundError).project).toBe("TEST")
      })
    )
  })
})
