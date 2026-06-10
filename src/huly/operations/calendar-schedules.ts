/**
 * Calendar schedule operations.
 *
 * @module
 */
import type {
  Calendar as HulyCalendar,
  Schedule as HulySchedule,
  ScheduleAvailability as HulyScheduleAvailability
} from "@hcengineering/calendar"
import type { Data, DocumentUpdate, Ref, Space } from "@hcengineering/core"
import { SortingOrder } from "@hcengineering/core"
import type { MeetingSchedule as HulyMeetingSchedule, Room as HulyRoom } from "@hcengineering/love"
import { Effect } from "effect"

import type {
  CreateScheduleParams,
  CreateScheduleResult,
  DeleteScheduleParams,
  DeleteScheduleResult,
  GetScheduleParams,
  ListSchedulesParams,
  ScheduleAvailability,
  ScheduleDetails,
  ScheduleSummary,
  UpdateScheduleParams,
  UpdateScheduleResult
} from "../../domain/schemas/calendar-schedules.js"
import { UPDATE_SCHEDULE_FIELDS } from "../../domain/schemas/calendar-schedules.js"
import type { Participant } from "../../domain/schemas/calendar.js"
import {
  CalendarId,
  DurationMinutes,
  MinuteOfDay,
  PersonId,
  PositiveDurationMinutes,
  RoomId,
  ScheduleId,
  Timestamp,
  TimeZoneId
} from "../../domain/schemas/shared.js"
import { HulyClient, type HulyClientError } from "../client.js"
import type {
  CalendarNotAccessibleError,
  NoUpdateFieldsError,
  PersonIdentifierAmbiguousError,
  PersonNotAnEmployeeError,
  PersonNotFoundError
} from "../errors.js"
import { ScheduleNotFoundError } from "../errors.js"
import { calendar, love } from "../huly-plugins.js"
import { buildParticipants, resolveCalendarRef } from "./calendar-shared.js"
import { resolveTodoOwner } from "./planner-shared.js"
import { clampLimit, hulyQuery, type StrictDocumentQuery } from "./query-helpers.js"
import { toRef } from "./sdk-boundary.js"
import { mergeUpdateEntries, requireUpdateFields } from "./update-guards.js"

type ScheduleWithMeeting = HulySchedule & Partial<Pick<HulyMeetingSchedule, "room">>

type ListSchedulesError =
  | HulyClientError
  | PersonIdentifierAmbiguousError
  | PersonNotFoundError
  | PersonNotAnEmployeeError
type GetScheduleError = HulyClientError | ScheduleNotFoundError
type CreateScheduleError =
  | HulyClientError
  | CalendarNotAccessibleError
  | PersonIdentifierAmbiguousError
  | PersonNotFoundError
  | PersonNotAnEmployeeError
type UpdateScheduleError =
  | HulyClientError
  | CalendarNotAccessibleError
  | NoUpdateFieldsError
  | ScheduleNotFoundError
  | PersonIdentifierAmbiguousError
  | PersonNotFoundError
  | PersonNotAnEmployeeError
type DeleteScheduleError = HulyClientError | ScheduleNotFoundError

const availabilityToHuly = (availability: ScheduleAvailability): HulyScheduleAvailability => {
  const result: HulyScheduleAvailability = {}
  for (const [day, slots] of Object.entries(availability)) {
    result[Number(day)] = slots.map((slot) => ({ start: slot.start, end: slot.end }))
  }
  return result
}

const availabilityFromHuly = (availability: HulyScheduleAvailability): ScheduleAvailability => {
  const result: Record<
    string,
    ReadonlyArray<{ readonly start: MinuteOfDay; readonly end: MinuteOfDay }>
  > = {}
  for (const [day, slots] of Object.entries(availability)) {
    result[day] = slots.map((slot) => ({
      start: MinuteOfDay.make(slot.start),
      end: MinuteOfDay.make(slot.end)
    }))
  }
  return result
}

const optionalTimestamp = (value: number | undefined) => value === undefined ? undefined : Timestamp.make(value)

const lookupRooms = (
  client: HulyClient["Type"],
  schedules: ReadonlyArray<ScheduleWithMeeting>
): Effect.Effect<Map<Ref<HulyRoom>, HulyRoom>, HulyClientError> =>
  Effect.gen(function*() {
    const roomIds = [...new Set(schedules.flatMap((schedule) => schedule.room === undefined ? [] : [schedule.room]))]
    if (roomIds.length === 0) return new Map()
    const rooms = yield* client.findAll<HulyRoom>(
      love.class.Room,
      hulyQuery<HulyRoom>({ _id: { $in: roomIds } })
    )
    return new Map(rooms.map((room) => [room._id, room]))
  })

const summarizeSchedule = (
  schedule: ScheduleWithMeeting,
  owner: Participant,
  rooms: ReadonlyMap<Ref<HulyRoom>, HulyRoom>
): ScheduleSummary => ({
  scheduleId: ScheduleId.make(schedule._id),
  title: schedule.title,
  owner,
  meetingDuration: PositiveDurationMinutes.make(schedule.meetingDuration),
  meetingInterval: DurationMinutes.make(schedule.meetingInterval),
  timeZone: TimeZoneId.make(schedule.timeZone),
  calendarId: schedule.calendar === undefined ? undefined : CalendarId.make(schedule.calendar),
  meetingRoom: schedule.room === undefined
    ? undefined
    : {
      roomId: RoomId.make(schedule.room),
      name: rooms.get(schedule.room)?.name
    },
  modifiedOn: optionalTimestamp(schedule.modifiedOn)
})

const scheduleDetails = (
  schedule: ScheduleWithMeeting,
  owner: Participant,
  rooms: ReadonlyMap<Ref<HulyRoom>, HulyRoom>
): ScheduleDetails => ({
  ...summarizeSchedule(schedule, owner, rooms),
  description: schedule.description,
  availability: availabilityFromHuly(schedule.availability),
  createdOn: optionalTimestamp(schedule.createdOn)
})

const buildOwner = (
  client: HulyClient["Type"],
  schedule: HulySchedule
): Effect.Effect<Participant, HulyClientError> =>
  Effect.map(
    buildParticipants(client, [schedule.owner]),
    (owners) => owners[0] ?? { id: PersonId.make(schedule.owner) }
  )

export const listSchedules = (
  params: ListSchedulesParams
): Effect.Effect<Array<ScheduleSummary>, ListSchedulesError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const query: StrictDocumentQuery<HulySchedule> = {}
    if (params.owner !== undefined) {
      query.owner = yield* resolveTodoOwner(client, params.owner)
    }
    const schedules = yield* client.findAll<ScheduleWithMeeting>(
      calendar.class.Schedule,
      hulyQuery(query),
      {
        limit: clampLimit(params.limit),
        sort: { modifiedOn: SortingOrder.Descending }
      }
    )
    const rooms = yield* lookupRooms(client, schedules)
    return yield* Effect.all(schedules.map((schedule) =>
      Effect.map(buildOwner(client, schedule), (owner) => summarizeSchedule(schedule, owner, rooms))
    ))
  })

export const getSchedule = (
  params: GetScheduleParams
): Effect.Effect<ScheduleDetails, GetScheduleError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const schedule = yield* client.findOne<ScheduleWithMeeting>(
      calendar.class.Schedule,
      hulyQuery<ScheduleWithMeeting>({ _id: toRef<ScheduleWithMeeting>(params.scheduleId) })
    )
    if (schedule === undefined) return yield* new ScheduleNotFoundError({ scheduleId: params.scheduleId })
    const rooms = yield* lookupRooms(client, [schedule])
    const owner = yield* buildOwner(client, schedule)
    return scheduleDetails(schedule, owner, rooms)
  })

export const createSchedule = (
  params: CreateScheduleParams
): Effect.Effect<CreateScheduleResult, CreateScheduleError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const owner = yield* resolveTodoOwner(client, params.owner)
    const calendarRef: Ref<HulyCalendar> | undefined =
      params.calendarId === undefined && params.calendarName === undefined
        ? undefined
        : yield* resolveCalendarRef(client, params.calendarId, params.calendarName)

    const data: Data<HulySchedule> = {
      owner,
      title: params.title,
      meetingDuration: params.meetingDuration,
      meetingInterval: params.meetingInterval,
      availability: availabilityToHuly(params.availability),
      timeZone: params.timeZone
    }
    if (params.description !== undefined) data.description = params.description
    if (calendarRef !== undefined) data.calendar = calendarRef

    const scheduleId = yield* client.createDoc(
      calendar.class.Schedule,
      toRef<Space>(calendar.space.Calendar),
      data
    )
    return { scheduleId: ScheduleId.make(scheduleId) }
  })

export const updateSchedule = (
  params: UpdateScheduleParams
): Effect.Effect<UpdateScheduleResult, UpdateScheduleError, HulyClient> =>
  Effect.gen(function*() {
    yield* requireUpdateFields("update_schedule", params, UPDATE_SCHEDULE_FIELDS)
    const client = yield* HulyClient
    const schedule = yield* client.findOne<HulySchedule>(
      calendar.class.Schedule,
      hulyQuery<HulySchedule>({ _id: toRef<HulySchedule>(params.scheduleId) })
    )
    if (schedule === undefined) return yield* new ScheduleNotFoundError({ scheduleId: params.scheduleId })

    type UpdateScheduleField = typeof UPDATE_SCHEDULE_FIELDS[number]
    type UpdateScheduleEntry = Effect.Effect<DocumentUpdate<HulySchedule>, UpdateScheduleError>
    type UpdateScheduleEntries = Record<UpdateScheduleField, UpdateScheduleEntry>
    const entries = {
      owner: Effect.gen(function*() {
        if (params.owner === undefined) return {}
        return { owner: yield* resolveTodoOwner(client, params.owner) }
      }),
      title: Effect.succeed(params.title === undefined ? {} : { title: params.title }),
      description: Effect.succeed(
        // Huly Schedule ignores `$unset` for this field; write the SDK's empty-string clear value for MCP `null`.
        params.description === undefined ? {} : { description: params.description ?? "" }
      ),
      meetingDuration: Effect.succeed(
        params.meetingDuration === undefined ? {} : { meetingDuration: params.meetingDuration }
      ),
      meetingInterval: Effect.succeed(
        params.meetingInterval === undefined ? {} : { meetingInterval: params.meetingInterval }
      ),
      availability: Effect.succeed(
        params.availability === undefined ? {} : { availability: availabilityToHuly(params.availability) }
      ),
      timeZone: Effect.succeed(params.timeZone === undefined ? {} : { timeZone: params.timeZone }),
      calendarId: Effect.gen(function*() {
        if (params.calendarId === undefined) return {}
        return { calendar: yield* resolveCalendarRef(client, params.calendarId) }
      }),
      calendarName: Effect.gen(function*() {
        if (params.calendarName === undefined) return {}
        return { calendar: yield* resolveCalendarRef(client, undefined, params.calendarName) }
      })
    } satisfies UpdateScheduleEntries

    const updateOps = mergeUpdateEntries(yield* Effect.all(Object.values(entries)))
    /* v8 ignore next -- requireUpdateFields guarantees at least one decoded update field reaches this point */
    if (Object.keys(updateOps).length > 0) {
      yield* client.updateDoc(calendar.class.Schedule, schedule.space, schedule._id, updateOps)
    }
    return { scheduleId: params.scheduleId, updated: true }
  })

export const deleteSchedule = (
  params: DeleteScheduleParams
): Effect.Effect<DeleteScheduleResult, DeleteScheduleError, HulyClient> =>
  Effect.gen(function*() {
    const client = yield* HulyClient
    const schedule = yield* client.findOne<HulySchedule>(
      calendar.class.Schedule,
      hulyQuery<HulySchedule>({ _id: toRef<HulySchedule>(params.scheduleId) })
    )
    if (schedule === undefined) return yield* new ScheduleNotFoundError({ scheduleId: params.scheduleId })
    yield* client.removeDoc(calendar.class.Schedule, schedule.space, schedule._id)
    return { scheduleId: params.scheduleId, deleted: true }
  })
