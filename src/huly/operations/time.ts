import { AccessLevel, type Calendar as HulyCalendar, generateEventId } from "@hcengineering/calendar"
import type { Channel, Employee as HulyEmployee, Person, SocialIdentity } from "@hcengineering/contact"
import {
  type AttachedData,
  type Doc,
  type DocumentQuery,
  generateId,
  type PersonId as CorePersonId,
  type Ref,
  SortingOrder,
  type WithLookup
} from "@hcengineering/core"
import type { ToDo as HulyToDo, WorkSlot as HulyWorkSlot } from "@hcengineering/time"
import {
  type Issue as HulyIssue,
  type Project as HulyProject,
  type TimeSpendReport as HulyTimeSpendReport
} from "@hcengineering/tracker"
import { Clock, Effect } from "effect"

import type {
  DetailedTimeReport,
  GetDetailedTimeReportParams,
  GetTimeReportParams,
  ListTimeSpendReportsParams,
  ListWorkSlotsParams,
  LogTimeParams,
  StartTimerParams,
  StopTimerParams,
  TimeReportSummary,
  TimeSpendReport,
  WorkSlot
} from "../../domain/schemas.js"
import type { TodoTitle, TodoVisibility } from "../../domain/schemas/planner.js"
import {
  IssueIdentifier,
  NonNegativeNumber,
  PersonName,
  TimeSpendReportId,
  Timestamp,
  TodoId,
  WorkSlotId
} from "../../domain/schemas/shared.js"
import type { LogTimeResult, StartTimerResult, StopTimerResult } from "../../domain/schemas/time.js"
import { isExistent, isNonEmpty } from "../../utils/assertions.js"
import { HulyClient, type HulyClientError } from "../client.js"
import type { IssueNotFoundError } from "../errors.js"
import { ProjectNotFoundError } from "../errors.js"
import { findProject, findProjectAndIssue, zeroAsUnset } from "./issues-shared.js"
import { clampLimit, hulyQuery, withLookup } from "./query-helpers.js"
import { toRef, toSocialIdentityRef } from "./sdk-boundary.js"

import { contact, time, tracker } from "../huly-plugins.js"

// SDK: Data<WorkSlot> requires calendar/user but server populates from auth context.
// SDK: WorkSlot.user is typed PersonId, but Huly queries accept Ref<Person> for user lookup.
// Brands erased at runtime; both are plain strings. The REST API treats them interchangeably in queries.
// eslint-disable-next-line no-restricted-syntax -- Ref<Doc> and PersonId are incompatible branded types, no single-step cast exists
const refAsPersonId = (ref: Ref<Doc>): CorePersonId => ref as unknown as CorePersonId

const toTimeReportDate = (date: HulyTimeSpendReport["date"]) => date === null ? null : Timestamp.make(date)

type LogTimeError = HulyClientError | ProjectNotFoundError | IssueNotFoundError
type GetTimeReportError = HulyClientError | ProjectNotFoundError | IssueNotFoundError
type ListTimeSpendReportsError = HulyClientError | ProjectNotFoundError
type GetDetailedTimeReportError = HulyClientError | ProjectNotFoundError
type ListWorkSlotsError = HulyClientError
type PlannerWorkSlotError = HulyClientError
type StartTimerError = HulyClientError | ProjectNotFoundError | IssueNotFoundError
type StopTimerError = HulyClientError | ProjectNotFoundError | IssueNotFoundError

interface WorkSlotCreationResult {
  readonly slotId: WorkSlotId
}

interface AddWorkSlotForTodoInput {
  readonly todoId: TodoId
  readonly date: Timestamp
  readonly dueDate: Timestamp
  readonly title: TodoTitle | ""
  // Markdown copied from the ToDo at scheduling time; empty string means no description.
  readonly description: string
  readonly visibility: TodoVisibility
}

interface PlannerWorkSlotInput extends AddWorkSlotForTodoInput {
  readonly title: TodoTitle
}

export const logTime = (
  params: LogTimeParams
): Effect.Effect<LogTimeResult, LogTimeError, HulyClient> =>
  Effect.gen(function*() {
    const { client, issue, project } = yield* findProjectAndIssue({
      project: params.project,
      identifier: params.identifier
    })

    const reportId: Ref<HulyTimeSpendReport> = generateId()

    // The server does not backfill employee on TimeSpendReport; resolve the
    // authenticated account's employee so the report renders (and is
    // deletable) in the Huly UI. Best-effort: fall back to null when the
    // account has no employee record.
    const socialIdentity = yield* client.findOne<SocialIdentity>(
      contact.class.SocialIdentity,
      hulyQuery<SocialIdentity>({ _id: toSocialIdentityRef(client.getPrimarySocialId()) })
    )
    const employee = socialIdentity === undefined ? null : toRef<HulyEmployee>(socialIdentity.attachedTo)

    const now = yield* Clock.currentTimeMillis
    const reportData: AttachedData<HulyTimeSpendReport> = {
      employee,
      date: now,
      value: params.value,
      description: params.description ?? ""
    }

    yield* client.addCollection(
      tracker.class.TimeSpendReport,
      project._id,
      issue._id,
      tracker.class.Issue,
      "reports",
      reportData,
      reportId
    )

    // Do NOT update issue aggregates here: the Huly server's tracker trigger
    // (doTimeReportUpdate via OnIssueUpdate) already maintains reportedTime
    // and remainingTime, and the collection tx maintains the reports count.
    // Manually incrementing them double-counts every report.

    return { reportId: TimeSpendReportId.make(reportId), identifier: IssueIdentifier.make(issue.identifier) }
  })

export const getTimeReport = (
  params: GetTimeReportParams
): Effect.Effect<TimeReportSummary, GetTimeReportError, HulyClient> =>
  Effect.gen(function*() {
    const { client, issue } = yield* findProjectAndIssue({
      project: params.project,
      identifier: params.identifier
    })

    const reports = yield* client.findAll<HulyTimeSpendReport>(
      tracker.class.TimeSpendReport,
      { attachedTo: issue._id },
      { sort: { date: SortingOrder.Descending } }
    )

    const employeeIds = [
      ...new Set(
        reports.map(r => r.employee).filter(isExistent)
      )
    ]

    const persons = employeeIds.length > 0
      ? yield* client.findAll<Person>(
        contact.class.Person,
        { _id: { $in: employeeIds } }
      )
      : []

    const personMap = new Map(persons.map(p => [p._id, p.name]))

    const timeReports: Array<TimeSpendReport> = reports.map(r => {
      const employeeName = r.employee == null ? undefined : personMap.get(r.employee)
      const employee = employeeName === undefined ? undefined : PersonName.make(employeeName)
      const date = toTimeReportDate(r.date)
      return {
        id: TimeSpendReportId.make(r._id),
        identifier: IssueIdentifier.make(issue.identifier),
        ...(employee === undefined ? {} : { employee }),
        date,
        value: r.value,
        description: r.description
      }
    })

    const estimation = zeroAsUnset(NonNegativeNumber.make(issue.estimation))
    const remainingTime = zeroAsUnset(NonNegativeNumber.make(issue.remainingTime))

    return {
      identifier: IssueIdentifier.make(issue.identifier),
      totalTime: issue.reportedTime,
      ...(estimation === undefined ? {} : { estimation }),
      ...(remainingTime === undefined ? {} : { remainingTime }),
      reports: timeReports
    }
  })

export const listTimeSpendReports = (
  params: ListTimeSpendReportsParams
): Effect.Effect<Array<TimeSpendReport>, ListTimeSpendReportsError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient

    type TimeSpendReportWithLookup = WithLookup<HulyTimeSpendReport> & {
      $lookup?: {
        attachedTo?: HulyIssue
        employee?: Person
      }
    }

    const query: DocumentQuery<TimeSpendReportWithLookup> = {}

    if (params.project !== undefined) {
      const project = yield* client.findOne<HulyProject>(
        tracker.class.Project,
        { identifier: params.project }
      )
      if (project === undefined) {
        return yield* new ProjectNotFoundError({ identifier: params.project })
      }
      query.space = project._id
    }

    if (params.from !== undefined || params.to !== undefined) {
      const dateFilter: DocumentQuery<HulyTimeSpendReport>["date"] = {}
      if (params.from !== undefined) dateFilter.$gte = params.from
      if (params.to !== undefined) dateFilter.$lte = params.to
      query.date = dateFilter
    }

    const limit = clampLimit(params.limit)

    const reports = yield* client.findAll<TimeSpendReportWithLookup>(
      tracker.class.TimeSpendReport,
      query,
      withLookup<TimeSpendReportWithLookup>(
        { limit, sort: { date: SortingOrder.Descending } },
        {
          attachedTo: tracker.class.Issue,
          employee: contact.class.Person
        }
      )
    )

    return reports.map(r => {
      const identifier = r.$lookup?.attachedTo?.identifier !== undefined
        ? IssueIdentifier.make(r.$lookup.attachedTo.identifier)
        : undefined
      const employee = r.$lookup?.employee?.name !== undefined ? PersonName.make(r.$lookup.employee.name) : undefined
      const date = toTimeReportDate(r.date)

      return {
        id: TimeSpendReportId.make(r._id),
        ...(identifier === undefined ? {} : { identifier }),
        ...(employee === undefined ? {} : { employee }),
        date,
        value: r.value,
        description: r.description
      }
    })
  })

export const getDetailedTimeReport = (
  params: GetDetailedTimeReportParams
): Effect.Effect<DetailedTimeReport, GetDetailedTimeReportError, HulyClient> =>
  Effect.gen(function*() {
    const { client, project } = yield* findProject(params.project)

    type TimeSpendReportWithLookup = WithLookup<HulyTimeSpendReport> & {
      $lookup?: {
        attachedTo?: HulyIssue
        employee?: Person
      }
    }

    const query: DocumentQuery<TimeSpendReportWithLookup> = { space: project._id }

    if (params.from !== undefined || params.to !== undefined) {
      const dateFilter: DocumentQuery<HulyTimeSpendReport>["date"] = {}
      if (params.from !== undefined) dateFilter.$gte = params.from
      if (params.to !== undefined) dateFilter.$lte = params.to
      query.date = dateFilter
    }

    const reports = yield* client.findAll<TimeSpendReportWithLookup>(
      tracker.class.TimeSpendReport,
      query,
      withLookup<TimeSpendReportWithLookup>(
        { sort: { date: SortingOrder.Descending } },
        {
          attachedTo: tracker.class.Issue,
          employee: contact.class.Person
        }
      )
    )

    const byIssueMap = new Map<string, {
      identifier?: IssueIdentifier
      issueTitle: string
      totalTime: number
      reports: Array<TimeSpendReport>
    }>()

    const byEmployeeMap = new Map<string, { employeeName?: PersonName; totalTime: number }>()

    let totalTime = 0

    for (const r of reports) {
      totalTime += r.value

      const issueKey = r.attachedTo
      const issue = r.$lookup?.attachedTo
      const identifier = issue?.identifier === undefined ? undefined : IssueIdentifier.make(issue.identifier)
      const existing = byIssueMap.get(issueKey) ?? {
        ...(identifier === undefined ? {} : { identifier }),
        issueTitle: issue?.title ?? "Unknown",
        totalTime: 0,
        reports: []
      }
      existing.totalTime += r.value
      const employee = r.$lookup?.employee?.name === undefined ? undefined : PersonName.make(r.$lookup.employee.name)
      const date = toTimeReportDate(r.date)
      existing.reports.push({
        id: TimeSpendReportId.make(r._id),
        ...(identifier === undefined ? {} : { identifier }),
        ...(employee === undefined ? {} : { employee }),
        date,
        value: r.value,
        description: r.description
      })
      byIssueMap.set(issueKey, existing)

      const empKey = r.employee ? r.employee : "__unassigned__"
      const employeeName = r.$lookup?.employee?.name === undefined
        ? undefined
        : PersonName.make(r.$lookup.employee.name)
      const empExisting = byEmployeeMap.get(empKey) ?? {
        ...(employeeName === undefined ? {} : { employeeName }),
        totalTime: 0
      }
      empExisting.totalTime += r.value
      byEmployeeMap.set(empKey, empExisting)
    }

    const byIssue: DetailedTimeReport["byIssue"] = Array.from(byIssueMap.values())
    const byEmployee: DetailedTimeReport["byEmployee"] = Array.from(byEmployeeMap.values())

    return {
      project: params.project,
      totalTime,
      byIssue,
      byEmployee
    }
  })

export const listWorkSlots = (
  params: ListWorkSlotsParams
): Effect.Effect<Array<WorkSlot>, ListWorkSlotsError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient

    /* eslint-disable @typescript-eslint/consistent-type-imports -- inline type for generic */
    type HulyWorkSlot = import("@hcengineering/time").WorkSlot
    /* eslint-enable @typescript-eslint/consistent-type-imports */

    const query: DocumentQuery<HulyWorkSlot> = {}

    if (params.employeeId !== undefined) {
      const person = yield* client.findOne<Person>(
        contact.class.Person,
        { _id: toRef<Person>(params.employeeId) }
      )
      if (person === undefined) {
        const channels = yield* client.findAll<Channel>(
          contact.class.Channel,
          { value: params.employeeId }
        )
        if (isNonEmpty(channels)) {
          const channel = channels[0]
          query.user = refAsPersonId(channel.attachedTo)
        }
      } else {
        query.user = refAsPersonId(person._id)
      }
    }

    if (params.from !== undefined || params.to !== undefined) {
      const dateFilter: DocumentQuery<HulyWorkSlot>["date"] = {}
      if (params.from !== undefined) dateFilter.$gte = params.from
      if (params.to !== undefined) dateFilter.$lte = params.to
      query.date = dateFilter
    }

    const limit = clampLimit(params.limit)

    const slots = yield* client.findAll<HulyWorkSlot>(
      time.class.WorkSlot,
      query,
      { limit, sort: { date: SortingOrder.Descending } }
    )

    return slots.map(s => ({
      id: WorkSlotId.make(s._id),
      todoId: TodoId.make(s.attachedTo),
      date: Timestamp.make(s.date),
      dueDate: Timestamp.make(s.dueDate),
      title: s.title
    }))
  })

const addWorkSlotForTodo = (
  client: HulyClient["Type"],
  params: AddWorkSlotForTodoInput
): Effect.Effect<WorkSlotCreationResult, PlannerWorkSlotError> =>
  Effect.gen(function*() {
    const slotId: Ref<HulyWorkSlot> = generateId()

    // Mirror the Huly UI's own work-slot creation (CreateToDoPopup): the
    // Planner renders slots from the user's personal calendar
    // (`<accountUuid>_calendar`) filtered by user/participants, so these
    // fields must be populated client-side — the server does not backfill
    // them, and empty values make the slot invisible in the UI.
    const person = yield* client.findOne<SocialIdentity>(
      contact.class.SocialIdentity,
      hulyQuery<SocialIdentity>({ _id: toSocialIdentityRef(client.getPrimarySocialId()) })
    )

    const slotData: AttachedData<HulyWorkSlot> = {
      date: params.date,
      dueDate: params.dueDate,
      title: params.title,
      description: params.description,
      allDay: false,
      participants: person === undefined ? [] : [toRef<Person>(person.attachedTo)],
      access: AccessLevel.Owner,
      reminders: [],
      visibility: params.visibility,
      eventId: generateEventId(),
      calendar: toRef<HulyCalendar>(`${client.getAccountUuid()}_calendar`),
      user: client.getPrimarySocialId(),
      blockTime: true
    }

    yield* client.addCollection(
      time.class.WorkSlot,
      time.space.ToDos,
      toRef<HulyToDo>(params.todoId),
      time.class.ToDo,
      "workslots",
      slotData,
      slotId
    )

    return { slotId: WorkSlotId.make(slotId) }
  })

export const createPlannerWorkSlot = (
  params: PlannerWorkSlotInput
): Effect.Effect<WorkSlotCreationResult, PlannerWorkSlotError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    return yield* addWorkSlotForTodo(client, params)
  })

/**
 * Start a timer on an issue.
 *
 * NOTE: This is a client-side timer placeholder. Huly does not have a native
 * timer API, so this only validates the issue exists and returns a start timestamp.
 * The client is expected to track the timer and call logTime when stopping.
 */
export const startTimer = (
  params: StartTimerParams
): Effect.Effect<StartTimerResult, StartTimerError, HulyClient> =>
  Effect.gen(function*() {
    const { issue } = yield* findProjectAndIssue({
      project: params.project,
      identifier: params.identifier
    })

    const startedAt = yield* Clock.currentTimeMillis

    return {
      identifier: IssueIdentifier.make(issue.identifier),
      startedAt: Timestamp.make(startedAt)
    }
  })

/**
 * Stop a timer on an issue.
 *
 * NOTE: This is a client-side timer placeholder. Huly does not have a native
 * timer API, so this only validates the issue exists and returns a stop timestamp.
 * The client should calculate elapsed time and call logTime to record it.
 */
export const stopTimer = (
  params: StopTimerParams
): Effect.Effect<StopTimerResult, StopTimerError, HulyClient> =>
  Effect.gen(function*() {
    const { issue } = yield* findProjectAndIssue({
      project: params.project,
      identifier: params.identifier
    })

    const stoppedAt = yield* Clock.currentTimeMillis

    return {
      identifier: IssueIdentifier.make(issue.identifier),
      stoppedAt: Timestamp.make(stoppedAt)
    }
  })
