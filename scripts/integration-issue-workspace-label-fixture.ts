import { NodeRuntime } from "@effect/platform-node"
import { Effect, Layer, Schema } from "effect"

import { HulyConfigService } from "../src/config/config.js"
import { AddLabelParamsSchema } from "../src/domain/schemas/issues.js"
import { TagIdentifier, TagReferenceId } from "../src/domain/schemas/shared.js"
import { TagTargetClass } from "../src/domain/schemas/tags.js"
import { HulyClient } from "../src/huly/client.js"
import { core, tags, tracker } from "../src/huly/huly-plugins.js"
import { findProjectAndIssue } from "../src/huly/operations/issues-shared.js"
import { ensureTagElement } from "../src/huly/operations/tags-shared.js"

const ResultSchema = Schema.Struct({ referenceId: TagReferenceId })

const seed = Effect.gen(function* () {
  const [, , project, identifier, label] = process.argv
  const params = yield* Schema.decodeUnknownEffect(AddLabelParamsSchema)({ project, identifier, label })
  const { client, issue } = yield* findProjectAndIssue(params)
  const tag = yield* ensureTagElement({
    targetClass: TagTargetClass.make(String(tracker.class.Issue)),
    titleOrId: TagIdentifier.make(params.label),
    fallbackCategory: tracker.category.Other
  })
  const referenceId = yield* client.addCollection(
    tags.class.TagReference,
    core.space.Workspace,
    issue._id,
    tracker.class.Issue,
    "labels",
    { title: tag.title, tag: tag.id, color: tag.color }
  )
  return { referenceId: TagReferenceId.make(referenceId) }
})

const clientLayer = HulyClient.layer.pipe(Layer.provide(HulyConfigService.layer))

NodeRuntime.runMain(
  seed.pipe(
    Effect.flatMap(Schema.encodeUnknownEffect(ResultSchema)),
    Effect.tap((result) => Effect.sync(() => process.stdout.write(`${JSON.stringify(result)}\n`))),
    Effect.provide(clientLayer),
    Effect.scoped
  )
)
