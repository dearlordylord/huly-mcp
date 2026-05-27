import type { Channel as HulyChannel } from "@hcengineering/chunter"
import type { Person, SocialIdentity, SocialIdentityRef } from "@hcengineering/contact"
import type { PersonId } from "@hcengineering/core"
import { Effect } from "effect"

import type { ChannelIdentifier } from "../../domain/schemas/shared.js"
import { HulyClient, type HulyClientError } from "../client.js"
import { ChannelNotFoundError } from "../errors.js"
import { chunter, contact } from "../huly-plugins.js"
import { findByNameOrId } from "./query-helpers.js"
import { toRef } from "./sdk-boundary.js"

// SDK: SocialIdentityRef = Ref<SocialIdentity> & PersonId. PersonId lacks the Ref<> phantom brand (__ref).
// Brands are erased at runtime; both are plain strings, so the cast is safe but no single-step path exists.
/* eslint-disable no-restricted-syntax -- PersonId → SocialIdentityRef: brands erased at runtime; both are plain strings */
const personIdsAsSocialIdentityRefs = (
  ids: Array<PersonId>
): Array<SocialIdentityRef> => ids as Array<SocialIdentityRef>
/* eslint-enable no-restricted-syntax */

export const findChannel = (
  identifier: ChannelIdentifier
): Effect.Effect<
  { client: HulyClient["Type"]; channel: HulyChannel },
  ChannelNotFoundError | HulyClientError,
  HulyClient
> =>
  Effect.gen(function*() {
    const client = yield* HulyClient

    const channel = yield* findByNameOrId(
      client,
      chunter.class.Channel,
      { name: identifier },
      { _id: toRef<HulyChannel>(identifier) }
    )

    if (channel === undefined) {
      return yield* new ChannelNotFoundError({ identifier })
    }

    return { client, channel }
  })

export const buildSocialIdToPersonNameMap = (
  client: HulyClient["Type"],
  socialIds: Array<PersonId>
): Effect.Effect<Map<string, string>, HulyClientError> =>
  Effect.gen(function*() {
    if (socialIds.length === 0) {
      return new Map<string, string>()
    }

    const socialIdentities = yield* client.findAll<SocialIdentity>(
      contact.class.SocialIdentity,
      { _id: { $in: personIdsAsSocialIdentityRefs(socialIds) } }
    )

    if (socialIdentities.length === 0) {
      return new Map<string, string>()
    }

    const personRefs = [...new Set(socialIdentities.map((si) => si.attachedTo))]
    const persons = yield* client.findAll<Person>(
      contact.class.Person,
      { _id: { $in: personRefs } }
    )

    const personById = new Map(persons.map((p) => [p._id, p]))
    const result = new Map<string, string>()

    for (const si of socialIdentities) {
      const person = personById.get(si.attachedTo)
      if (person !== undefined) {
        result.set(si._id, person.name)
      }
    }

    return result
  })
