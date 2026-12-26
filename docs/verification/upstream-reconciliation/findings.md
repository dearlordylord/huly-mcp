# Huly / Platform / client reconciliation findings

This register preserves defects and concrete suspicions for follow-up after the investigation. An entry does not mean the product has been fixed. Differences without an established failure remain in the capability inventory. The initial entries were added on 2026-12-22; that is not the date of every earlier check.

Evidence levels are distinct: public CLI/MCP against a running system; execution of source code or an installed library; and source-based hypotheses. Each finding records its scope, reproduction, limits and next step. Add new findings immediately; retain disproved hypotheses with the reason for rejecting them.

## REC-001. Our Markdown converter cannot read Platform callout and GIF nodes

**Status:** reproduced client failure. Not fixed.

Platform saves and reopens documents containing `callout` and `gif` nodes. Reading these documents through CLI and MCP fails during conversion; ordinary text passes. The archived experiment created nodes through registered editor commands rather than testing toolbar buttons.

Repeating the installed `@hcengineering/text-markdown` 0.7.21 public `markupToMarkdown` call on archived saved documents produced ``Token type `callout` not supported by Markdown renderer`` and the corresponding error for `gif`. Ordinary text passes before and after both checks.

Evidence: [archived CLI/MCP experiment](baseline-v4/evidence-index.md#fa2b507274cffba6cb79baef03bd44d94ade8ff44dfd22c79b7e7a250ea68f81), [versions and limits](baseline-v4/evidence-index.md#ec5e84d99a1c548c9faed4f765f4efe81fb7a5b855749b4073bef4a48a94c956), [repeatable installed-converter check](baseline-v4/evidence-index.md#72cde9ff8f514cdf8c59abc855182e3b1e9f8aca0e1cbbdb9c9b965b2f61900f), [result and hashes](baseline-v4/evidence-index.md#b006a33afa389f33d3d42bb48d363a62f272c0829eab620bde5c29975e6cc12a), [independent consumer-binding review](baseline-v4/evidence-index.md#6b220fd938e00e731a4c3fc4092f805ec5dcdd2712bc6381be5617a4db4dc78f).

A fresh read after restarting the existing deployments reopened the saved GIF document in Platform 0.7.445, then reproduced the CLI failure and MCP `HulyConnectionError`. The same archived client build read the ordinary Huly 0.7.437 document successfully through both entrypoints. Read-only browser inspection found the callout/GIF schema nodes and commands in Platform, and neither in Huly. This repeat did not create or save content, exercise toolbar actions, or repeat the callout read. Evidence includes [browser inspection](baseline-v4/evidence-index.md#dd187aa7552496f6d1a93cfc79e271b9d9a210110be570f1b2606c6c21a6fc3f), [Platform read](baseline-v4/evidence-index.md#00e35a4570f213e1d17b12eec34cc7e7a31031bd86f88d7e8f777196d859cccc), [Huly control](baseline-v4/evidence-index.md#487ef251bd0ea86ade5c140d55d2189467aa33100b3b2e2b6d094e1a71b04847), and [deployed image identities](baseline-v4/evidence-index.md#9eabd1aa150801cb3e3c3ea5135d4fe6fe6f208c72c92d78276971728d58f9c2). Source pins and deployed images remain distinct; this does not qualify the current working-tree build.

Limits: the converter replay is not a fresh full CLI/MCP or UI run. A package version does not establish source equality with Huly. Huly's native editor composition was investigated separately; this result does not classify the absence of Platform nodes in Huly as a Huly defect.

Next: after the investigation, decide support policy for these nodes and add a regression check using real saved documents.

## REC-002. Our meeting-minutes reads reject Pending

**Status:** reproduced CLI and MCP failure on Platform 0.7.445. Not fixed.

The visible `Meeting Room 1 → Start meeting` action created a record with status `Pending` (`2`). Listing a result containing that record and reading the record itself fail the client's output schema. Our mapping and schema admit only Active/Finished.

Full reproduction, commands, source pin and evidence: [pending-minutes-invalid-output.md](pending-minutes-invalid-output.md).

Limits: the same status-mapping gap was established for `Scheduled=7`, but no real Scheduled record was created. This case does not certify the latest deployed Huly.

Next: support the confirmed status and check Scheduled separately. Enum discovery found this case without being given the capability name.

## REC-003. A Platform query result updates while the shared cache remains stale

**Status:** reproduced using Platform source; independent review repeated the scenario. Not confirmed in a deployed product. Not fixed.

For an already registered query, `getCurrentDoc` puts a document clone into the result but passes the original object to `Refs`. A subsequent update of the nested lookup document changes the result to `modifiedOn=11`, while `Refs.findFromDocs` returns the nested document with `modifiedOn=10`. Aligning the references and using the initial-registration branch remove the discrepancy in control scenarios.

Evidence: [description and execution](baseline-v4/evidence-index.md#7d8bbde84539c2c54d00ceef40e1a221aa20fd41689bc77a1eb77eeabeac609b), [reproduction](baseline-v4/evidence-index.md#0e44061255c58becc1e8cac805b405ebf7743bc2aadee6dddf5ccfa6a29bd875), [result, source hashes and limits](baseline-v4/evidence-index.md#df60c6321630ccd16075d73ad18e23af5e53d5fde35608c682599b988154533b).

Limits: methods from Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` ran with explicit test ports. Cloning uses `structuredClone`; lookup is restricted to the tested `_id`. This does not prove stale UI, the scenario's frequency in the product, or an MCP failure.

Independent review: [verdict](baseline-v4/evidence-index.md#c15c869c79d9c9ba0c68f25f2aca20035ee0edbd4878dfbd6b06f1c5350757ad). Next: reproduce against running Platform and check consequences for a real query.

## REC-004. Older text-core can classify GIF content as empty

**Status:** library-function difference confirmed; no client or native Huly failure established.

For a saved Platform GIF, current Platform functions report nonempty content and distinguish it from `EmptyMarkup`. Historical Platform and the inspected current Huly source report empty content and equality with `EmptyMarkup`. Emptiness functions have consumers beyond the editor, so consequences require checking the actual consumer.

Evidence and replay: [source-module execution report](baseline-v4/evidence-index.md#70bf76dfa827530dd5ec59aa626fe08926f79fb77f0be1f82dc2b7aa9ae614d3).

Limits: the inspected native Huly editor does not create this Platform node. Neither our installed emptiness package nor a concrete client operation was tested here. Text extraction from the saved callout containing a paragraph is identical in all three versions. An additional native check with a valid callout containing a heading between paragraphs differs: Platform prior and Huly target return `BeforeTitle After`; Platform target returns `Before Title After`. This is a text-extraction difference, not a UI or notification-delivery check. [Independent review and limits](baseline-v4/evidence-index.md#ea3f7f5212dce581e7b0b957921416b05736d3934c346368ab3bc1d54124ac48).

A further source trace follows `AttachmentRefInput.isEmptyDraft` → new-message arrow-key handler → selection of the previous own message for editing. This input explicitly includes GIF; a nonempty GIF draft suppresses navigation to the previous message. [Exact source facts and limits](baseline-v4/evidence-index.md#718a0459d26986ca1c4ddee4b219cb2f0bfd92304ed41cbabf64296d3b20ae89). No browser event was reproduced; this does not establish an attachment-upload failure.

Next: check concrete consequences in the running product. Do not automatically promote a library difference to a product bug.

## REC-005. Huly's Polish upload label returns its identifier

**Status:** reproduced through a native localization call; upload UI not checked.

For the tested values 1, 2 and 5, Huly returns the identifier instead of Polish text, while Platform formats the text. This is a separate localization problem, not established CLI/MCP incompatibility.

Evidence: [check](baseline-v4/evidence-index.md#df0844d0983dfa8d88bc44cd6b5194e08d889dd4c115e9dfd3c374f98ee10322), [result](baseline-v4/evidence-index.md#da19c2d1b90f8225fb0a80d5c4adc9ae2ce6f576622a8bc64724cca1d2290a65), [independent review](baseline-v4/evidence-index.md#1e5aa621d67a009e4c8d84e078e766bc342435d6329cf3791990a79d2fbca619).

Next: confirm the label in running Huly with Polish selected.

## REC-006. A reminder remained after UserProfile deletion in Platform

**Status:** observed on running Platform; product-defect status remains unresolved.

An ordinary owner SDK call created an Event attached to UserProfile. After Person deletion through CLI, a fresh session found Person/Profile absent but the Event still present. The owned test Event was then deleted. Direct lookup of the collector mixin on UserProfile differs from ancestor lookup; finding a handler through ancestors does not prove deletion dispatch reaches it.

Evidence: [result and scenario limits](baseline-v4/evidence-index.md#ff92d7876f14e635a3cb6f03e16c1b5793a848e60e07629eca63c13183a643be).

Limits: no native form for creating such a Profile reminder was found. A later observation after waiting and the latest Huly's behavior remain unestablished.

Next: establish whether this attachment is supported and check the actual deletion/cleanup route. Do not identify a missing ancestor mixin as the cause before checking real dispatch.

## REC-007. Emptiness changes affect synchronization and recovery candidates

**Status:** direct source callers found; no product failure proven.

Platform's calendar function `shouldPushDescriptionUpdate` uses `areEqualMarkups` and `isEmptyMarkup`; GitHub synchronization calls `areEqualMarkups` before `collaborator.updateMarkup`. Administrative processing in `dev/tool/src/markup.ts` clears the field when `isEmptyMarkup(value)` returns true. The changed GIF classification therefore requires checking these concrete paths; the earlier 55-dependency review did not establish their coverage.

Evidence: [exact source intervals](baseline-v4/evidence-index.md#4459da22a5e45ba3710a0acadb5f5d6fd1cb6cf3781e764f1cb551ee4ed8466e), [comparison with the existing inventory](baseline-v4/evidence-index.md#b4f90d953c51606a8704958f92f1df7bd4e0a228655524756efaaf937334c1c3); library reproduction is REC-004.

Library exports, registered routes and five concrete additional dependencies have now passed [independent review](baseline-v4/evidence-index.md#4cee22066024c0e9d107a93502418fd944d2bc3382cea950b481f3c4ff653e07). Library checks and codec registration establish valid GIF input; actual GIF use in calendar and GitHub remains unestablished. Synchronization and recovery were not executed. Neither data loss nor a missed update is proven. The other 23 capability matches involving the same GitHub file were reviewed separately: one gained a synchronization-state persistence dependency, 21 need no new dependency on this change, and one was separated into its own capability: transferring task completion marks from an incoming GitHub description into `ToDo.doneOn`. [That capability mapping](baseline-v4/evidence-index.md#5489c8734be75410124835d8e1894692cf0e997cd887bd104f661e57c1283eec) uses target commits for Huly, Platform and our client. Both products contain inbound synchronization; our client exposes direct ToDo completion/reopening and outgoing issue publication. These are different contracts. Combined GIF + task input containing `todoid` and real synchronization were not executed; the separate capability has not entered the accepted inventory.

Next: complete capability bindings and add missing reconciliation dependencies. Run recovery checks only on isolated data.

## REC-008. Huly's local Compose configuration differs from the source account-service contract

**Status:** configuration/consumer mismatch; failure of the running image not confirmed.

The inspected Huly account Compose block supplies `MONGO_URL`, while the corresponding `serveAccount` requires `DB_URL` and `PROCEED_V7_MONGO=true` for MongoDB. Platform adds both parameters and `OLD_ACCOUNTS_URL` for migration. The Compose image is not pinned by digest; equality between its code and the inspected source is unestablished.

Evidence: [parameter review and limits](baseline-v4/evidence-index.md#ba80a2841a51e3439cd7c8ef448a2b849d78ebf4455c75207ef23478c4a3f24a), [independent review](baseline-v4/evidence-index.md#9a65ccb447daba50bb8245cbad310a6b1754c24371d8e73535654c4cf6cad553).

Next: identify the exact image and check startup in isolation. Running databases and migrations were not changed. This does not prove failure of the latest deployed Huly or our client.

## REC-009. A new Test Run description is assigned to TestResult

**Status:** the same suspicious source route exists in Huly and Platform; product failure and the intended contract remain unverified.

In `NewTestRunPanel.svelte`, local `description` is bound to the editor. A TestRun is first created with `object.description = null`. Then, while iterating selected test cases, a nonempty description is saved under `makeCollabId(TestRun, id, 'description')`, and the returned reference is assigned to `TestResult.description`. The inspected function does not write that reference into TestRun itself. This could mean the run description cannot subsequently be read through the run's own field. Data loss cannot yet be claimed: the reference is stored in results, and the initial investigation had not traced the subsequent read route.

Evidence: [20 exact source observations, including writes and actual editor props](baseline-v4/evidence-index.md#526674964bbd6904a4c7ae33d5d0c4f8c2c2281f66d8f4e5d65579647a6ec1ae). Each fact supplies its Platform pin; code was not executed.

Follow-up: [both products and the editor route compared](baseline-v4/evidence-index.md#2d823f9ab730c69719ac37762d4def216dec37c6e546d3e9de131d9b48045e10). In both systems, EditTestRun reads the description from the run object; createContent stores JSON and returns references without writing the object's field. Complete files differ, but the corresponding branches behave alike in source.

Next: trace collaborative-editor loading when the field is `null`, then perform isolated creation and an independent read. Do not attribute this to the GIF change or call it a proven product divergence.

## REC-010. An unfinished Kafka producer connection can outlive close

**Status:** suspected lifecycle problem in Platform source; real Kafka and product consequences not checked.

In `PlatformQueueProducerImpl`, `close()` sets `closed = true`, clears `connected` and calls disconnect, but does not await an already started connect. The successful-connect handler can subsequently set `connected = true` again. In `ensureConnected()`, that branch is checked before `closed`, so this promise-completion order admits a subsequent send to the driver after close. Successful delivery after closing, actual driver reconnection and data loss are not proven.

Evidence: [independent Kafka review and exact source references](baseline-v4/evidence-index.md#6d6fbbc0b9fb3f1c79b49f4541f62f1c313239c4679cb40aaa089624e0a83baf). Platform pin: `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`. Our client does not contain this Kafka producer; its document write may indirectly reach the server queue. The corresponding outcome in current Huly has not been established separately, so this cannot yet be called a new Platform-only regression.

Next: check connect/close/send ordering through explicit ports, then the actual KafkaJS lifecycle. Added upstream tests were read as source, not run.

## REC-011. Destroying a tooltip action does not always cancel delayed display

**Status:** the same suspicious source route exists in Huly and Platform; visible browser failure not reproduced.

Both `destroy()` implementations close the tooltip only when it is already displayed and belongs to the node, then remove event handlers. If display is scheduled but the tooltip is not yet visible, this branch does not cancel the timer. The delayed callback can therefore run after action destruction unless another path cancels it. A tooltip appearing for a removed element and user-visible consequences still require checking the actual calling component.

Evidence: [independent UI review](baseline-v4/evidence-index.md#1d6f0e13035141e5a641f73eb9b3e1adad29d1ebc06fb0253ba95cde8b7917f1), [target-commit destroy comparison](baseline-v4/evidence-index.md#12fa419d08a033a341c61318f4c9cbb1f85a12b1a4da011873c9697334cebfc6). This does not establish that our client lags behind or that Platform introduced a new regression. Browser and timers were not run.

Next: check the actual hover → destruction-before-delay lifecycle, separately from Platform's new tooltip-cancellation path when a popup opens.

## REC-012. Huly mutates cached Process context before returning a transaction

**Status:** concrete source-based suspicion in Huly; user-visible failure, effects on other workspaces and client incompatibility not reproduced.

State-removal and transition-change handlers obtain Process through `modelDb.findObject` and pass it to `syncContext`. In Huly, this function writes new action/result entries directly into `_process.context`, then returns a separate update transaction. `MemDb.findObject` returns the object from its internal map without copying. This route therefore changes the original cached object while computing the derived transaction. Target Platform builds changes in a separate shallow context copy. Persisting the final document and behavior after a later commit failure were not checked here.

Evidence: [exact intervals for both products and the cache](baseline-v4/evidence-index.md#d6c4c9a0e5d3548b7e7b729b247a8d29fd55430f430735a3bb93deb565ceb413). Huly pin: `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`; Platform pin: `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`. This is a server implementation difference; it does not establish a client defect. Independent source review of the complete process packet is finished; [actual registrations and additional intervals](baseline-v4/evidence-index.md#1533c3134496c4e3ca00f9a7bf5b83b227c00e8c452b9e52c9ec4449258b2573) show `isAsync: true`. The [asynchronous derived-transaction return route](baseline-v4/evidence-index.md#fdc6ecbf1c7bab869c0b2df2e7ca179caac9299d13d36755049ed1bd3b803099) was also checked.

Next: check the real asynchronous handler and independently read the original object before applying returned transactions; assess product consequences separately. Native execution and Docker checks have not been performed.

## REC-013. An archived space remains eligible for Huly's starred-space projection

**Status:** conditional difference confirmed in source; live browser visibility not checked.

Both products support starred spaces. Navigator's query restricts classes and user membership but does not exclude archived records. Inspected Huly then filters its starred list only by the presence of SpacePreference. With `hideStarred=false`, an archived record carrying that preference passes this filter. Target Platform's called `getStarredSpaces` additionally checks `!space.archived`.

Evidence: [queries and filters from both products with exact Git pins](baseline-v4/evidence-index.md#e90c4a263729783562cbf266a05b31d15505779a168d0285dd9e3cc62d6de7db). This is a native navigation difference, not a proven MCP defect. Browser calls, server-side query restrictions and actual rendering were not exercised.

Next: archive an accessible space that was previously starred, independently reread its record and check both products' navigation; restore it and check its return.

## REC-014. Huly expands trigger selectors directly in the model object

**Status:** source route establishes mutation of the original object; incorrect trigger execution not reproduced.

`Triggers.init` obtains model rows through `findAllSync`, which returns documents without copying. Huly stores `txMatch` by reference and expands `objectClass` and `attachedToClass` in place during `apply`. A selector carrying these conditions therefore changes in the original model object too. Target Platform copies `txMatch` during registration. A collection-only selector or absent `txMatch` does not establish this mutation.

Evidence: [model reads, registration and condition expansion in both products](baseline-v4/evidence-index.md#89aea8485b806f4934370d3877f57ac06da89f309b920de97be793234ac5b14d). Actual Activity registrations and handlers are bound in a separate one-key review. Effects on other workspaces, matching errors and MCP incompatibility remain unestablished.

Next: independently read the original selector before and after a real trigger-engine pass; check consequences for transaction matching separately.

## Do not treat these as confirmed bugs

- Huly without `indexedDB`: ReferenceError was reproduced in a restricted library context; ordinary and restricted-storage `projects list` scenarios passed on both systems. CLI failure is not proven.
- REST retry: retry-limit differences between Platform and Huly/SDK were established. A policy difference alone does not prove a defect; this check did not exercise real HTTP through the public client.
- Gantt `undoFlash`: the full View → Canvas → Bar route was not traced. Absence of a browser effect is not proven.
- The alleged incorrect notification ID was disproved by executing the real transaction constructor and document projection.
- Moving meeting minutes to Floor does not mean our list/get tools reject them. The earlier suspicion was rejected; looking up the active room separately is not the same as reading meeting minutes.

Detailed checks and limits are preserved in the [working checkpoint](wave-007-functional-checkpoint.md). Complete inventory of differences remains a separate reconciliation deliverable. This register does not replace it or classify every difference as a bug.

## REC-015. Bulk invalidation may refresh a local model without receiving its changed transactions

**Status:** concrete source-based question in Platform; reachable model-change batches and user-visible stale data are not established.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, `ClientSession.broadcast` replaces batches above 10,000 transactions with a BulkUpdate containing affected classes. `ClientImpl.updateFromRemote` updates its local model from full transactions whose `objectSpace` is Model. Query handles BulkUpdate by refreshing matching queries, but `ClientImpl.findAll` serves model-domain queries from that local model. Refreshing the query alone does not establish that its underlying model received the missing transactions.

Evidence: [pinned source intervals and hydrated excerpts](baseline-v4/evidence-index.md#feb446e0526ba80cd12484367c4e1c701acaabff5f66ea14d09be1072241702d), specifically `server-bulkupdate-producing-threshold`, `platform-core-client-forwards-notify`, `platform-query-bulkupdate-refreshes-classes`, and `platform-model-client-routes-domain-model`. These establish the separate mechanisms, not a failing product route.

Next: trace whether model transactions can reach this batch replacement, or whether model reload, session reset, or producer restrictions prevent it. Preserve the mapping as unresolved until that route is established. No runtime/stress test was run, and no client incompatibility or Huly parity is claimed.

## REC-016. Workspace-avatar backfill can mistake equal blob metadata for equal contents

**Status:** conditional defect established in Platform source; no operator command was run and no affected workspace was observed. This is an upstream operator utility, not a defect reproduced in our MCP/CLI.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, `backfill-workspace-avatars` treats an existing fixed `logo` blob as an earlier copy when its size and content type match the blob currently named by `WorkspaceSetting.icon`. It does not compare contents. If the blobs contain different bytes with the same size/type, the default non-force, non-dry-run path skips copying and updates `icon` to `logo` anyway. The selected source icon is therefore not preserved by that path. The original source blob remains stored.

Evidence: [complete pinned diff](baseline-v4/evidence-index.md#078a82b7397be9711d3aaebbe1134e3ad428dd001c7795ce8e3a76c2f5fc7506), `dev/tool/src/workspaceAvatar.ts`, especially `alreadyCopied` and the later conditional copy/setting update; [source facts and projection routes](baseline-v4/evidence-index.md#9db7be691d07ea67ccd9e1deb308f2116c74ceb80f51fe36ae2f175ebc83cb0b). The independent review already records that equal metadata does not establish equal contents.

Next: validate the branch in a disposable isolated workspace using two distinct blobs with equal size and content type, then independently inspect their bytes and the stored setting. No existing-workspace backfill, storage write, screenshot, or deployed avatar change was performed here.

## REC-017. Huly's legacy collaborator migration can iterate a current collection count

**Status:** conditional defect established in Huly source; no migration was executed and no affected workspace was observed. This is an upstream upgrade path, not a reproduced MCP/CLI failure.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, the current Collaborators mixin declares `collaborators` as a numeric collection size. The retained `migrate-collaborators-v2` callback traverses records carrying that mixin but checks only for an undefined value or a zero `.length` before iterating it. A numeric count such as `1` passes that check and reaches `for...of` on a non-iterable number. If the upgrade state is pending and selects such a record, conversion fails at that point.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` requires a nonempty array before conversion; it skips and counts a numeric value without removing that record's mixin. This guard does not validate individual account elements.

Evidence: [exact pinned schema, count type, callback, migration registration and Platform guard](baseline-v4/evidence-index.md#86956a1257614aa620d296fc6f0b0cfbf2e9c8d295168951cec22abdcd689aac). The callback's registration establishes a current source route, not that an existing workspace still needs it. No claim is made about migration-state prevalence, recovery after a failed upgrade, or deployed Huly behavior.

Next: execute the actual migration callback with explicit in-memory migration ports and numeric, empty-array and legacy-array records; independently inspect requested writes and completion-state handling. Do not rerun migrations on an existing workspace to validate this condition.

## REC-018. Employee deactivation prepares push-subscription removals but does not return them

**Status:** conditional defect established in both pinned upstream implementations; no employee was deactivated and no live subscription was inspected. This is an upstream notification handler, not a reproduced MCP/CLI failure.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` and Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, `OnEmployeeDeactivate` finds push subscriptions for a Person whose Employee mixin becomes inactive. It constructs removal transactions in a local `res` array, then returns the separate `result` array initialized empty. The constructed removals are therefore not returned to the trigger caller. This establishes the missing output of this handler; it does not establish that every product cleanup path leaves subscriptions stored.

Evidence: [both pinned handler bodies and model registrations, source intervals and hashes](baseline-v4/evidence-index.md#b60b20ed502ea9e0169f366c0127e1c05fa62e674adda0ed06b4928f3ddda8c5). [Registered Employee-mixin route and handler consumer review](baseline-v4/evidence-index.md#add1ff687598de62b20ce85b6cb5256dd90ad30bd2c992fa998f65803826625b) establishes the Platform model registration. The affected cleanup relationship remains unresolved in reconciliation. No push transport request, authentication probe or product mutation was performed.

Next: verify the actual handler's returned transactions using explicit in-memory dependency ports, then separately inspect a disposable workspace's resulting subscription records when product verification is authorized.

## REC-019. Initializer find steps do not pass their configured query

**Status:** defect established in both pinned upstream source implementations; no initializer script or product query was executed. This affects the workspace initializer, not our public MCP/CLI query operations.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` and Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, the registered initializer step dispatcher awaits `processFind`. Inside that method, `fillProps(step.query, vars)` is asynchronous but its returned Promise is spread into the query passed to `client.findOne` without awaiting it. The configured query fields are therefore not obtained from the fulfilled value. A find step can select an unintended document of the requested class or report no document, depending on the records and underlying query behavior. No such selection was observed here.

Evidence: [both pinned dispatchers, find methods and asynchronous helper declarations, with literal intervals and hashes](baseline-v4/evidence-index.md#1595e75feb9af8723507dae7637a9785b590b8b8935c755766796962db42235d). The reviewed server-tool initialization ordering preserves this issue on both products; the new Platform strict preflight may prevent the later script from running when model preparation fails, but does not repair the find method.

Next: exercise the actual initializer entrypoint with explicit in-memory client ports, a nonempty variable-dependent query and two distinguishable documents, and inspect the query received by the client. No existing workspace initialization or operator action is needed to isolate this contract.

## REC-020. Huly discards ordinary transactions preceding a conditional transaction in one batch

**Status:** conditional handler defect established in Huly source; no affected product batch or public client failure was observed.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, ApplyTxMiddleware collects ordinary transactions in `part`. When a following TxApplyIf arrives, it replaces `part` with an empty array before forwarding it. The collected prefix is therefore not forwarded by that branch. Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` forwards the collected prefix before clearing it.

Evidence: [both exact pinned prefix branches](baseline-v4/evidence-index.md#525f26abe20e12143ce159d68b87aaffe7c36b93a624d6e7b13db7f91553960f). Current traced document/issue movement callers send a single conditional envelope and do not establish the mixed-prefix input. This finding must not be reported as a reproduced failure of those callers.

Next: exercise the actual middleware through explicit transaction ports with an ordinary transaction followed by TxApplyIf, independently inspect forwarded transactions, and identify a current product producer of that mixed batch. No workspace write was performed.

## REC-021. Huly does not reserve a conditional transaction's scope before waiting

**Status:** conditional serialization defect established in Huly source; concurrency and stored outcomes remain untested.

At the same Huly pin, two later operations can both read the same existing scope Promise and wait for it. After that predecessor finishes, each continuation installs its own Promise and starts condition checks without waiting for the other continuation. The scope map therefore does not serialize that schedule. Platform reserves each new tail before waiting and removes only its own current tail when releasing it.

Evidence: [both pinned scope implementations](baseline-v4/evidence-index.md#525f26abe20e12143ce159d68b87aaffe7c36b93a624d6e7b13db7f91553960f). [Concrete scoped producers and pipeline registration](baseline-v4/evidence-index.md#11f0f5a56834b614198ff9b1f00bf5661c805636d8741c8dd86029ba2b1f9aaa) include teamspace-scoped document moves, root-scoped issue movement, Process Card events, same-email employee preparation and sequence guards. These source routes establish possible shared scopes; no concurrent request, predicate violation or persisted data loss was observed.

Next: qualify the actual middleware with controlled in-memory predecessor barriers and independently inspect condition-check/forwarding order before testing disposable product operations. No existing-workspace concurrency experiment was run.

## REC-022. Activity creation-collapse fallback parses ten instead of ten thousand

**Status:** default-value defect established in both pinned upstream source implementations; no browser feed or product grouping was executed.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` and Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, the creation-collapse threshold reads a stored override or passes the literal string `10 * 1000` to `parseInt`. JavaScript parses its numeric prefix as `10`; it does not evaluate the multiplication. The nearby comment specifies ten seconds, while the comparison uses the raw message timestamp difference. With no stored override, the code therefore uses ten timestamp units rather than the intended ten thousand. Updates outside that shorter interval remain separate instead of being folded into the creation entry, subject to the other grouping conditions. A valid stored override can avoid this default path.

Evidence: [both pinned defaults and direct threshold comparisons](baseline-v4/evidence-index.md#af1ab595c668bcd5e8894eec384bc5d2365d79bddfd63fe56bd56a0d8c8cb596). Platform adds a localStorage-existence check but retains the same fallback text. This is upstream activity display logic, not a reproduced failure in our MCP/CLI. Translation, storage configuration and observed feed behavior were not checked.

Next: execute the actual grouping helper with explicit storage configuration and timestamped messages inside and outside ten milliseconds and ten seconds, then separately verify a disposable feed. No product code was changed.

## REC-023. Inbox scroll loading does not recover when pagination rejects

**Status:** conditional failure-handling defect established in both pinned upstream components; no rejected product request or stuck browser was observed.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` and Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, InboxNavigation sets its own `isPrevPageLoading` flag before calling `navClient.prev()`, then clears it only in a fulfillment callback. If that Promise rejects, the component flag stays true and later scroll events fail its loading guard. The visible component has no rejection reset. Platform fixes the separate NavigationClient flag with `finally`, but that does not reset the caller's component flag. Huly's client flag also lacks that reset.

Evidence: [both exact caller and client implementations](baseline-v4/evidence-index.md#e22f2d88cf02a15c8ceaa425c2c90cb9b3a15a9be2a6d838d1c19bbfb2ff65b7). This describes the conditional result of a rejection; it does not establish how often the downstream query implementation rejects or reproduce a network failure. It affects native Inbox pagination, not our MCP/CLI.

Next: exercise the actual pagination caller with an explicitly rejecting page-loading port and inspect both flags and a second scroll attempt; then verify a disposable browser session. No runtime or product mutation was performed here.

A separate removal-queue hypothesis was rejected during this review. The native queue receives `removeNavigationItem`, which catches removal/selection errors and calls the analytics error handler. Supplying a raw rejecting callback to the queue would not reproduce that caller contract. [Pinned caller and callback wiring](baseline-v4/evidence-index.md#83ee5e43c57b1064d5eb0b15466dccf856cbea9d38db9ee69bcd01ea7db4db51) preserve the disproof; failure of the analytics handler itself was not investigated.

## REC-024. Huly drops migration partial-reindex requests at the workspace consumer

**Status:** source-established event-routing defect in pinned Huly; pinned Platform contains a forwarding correction. No migration, search query, queue delivery or deployed index was exercised.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, the tracker `milestone-search-reindex-v1` migration calls `client.reindex` for Milestone. The migration client sends the request through the Workspace-topic producer supplied by the workspace service. The fulltext service subscribes separately to Workspace and Fulltext topics. Its Workspace handler handles full-reindex and lifecycle events but has no partial Reindex case, so this request does not reach its Fulltext handler through that route. A successful enqueue lets the migration callback finish and its completion state be recorded; that state does not establish that indexing happened.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` forwards partial requests, unless the workspace is restoring, and adds `milestone-search-reindex-v2` to repeat the request. Existing Huly milestones can therefore miss this migration's intended indexing pass. This does not prove every milestone is absent from search: another full reindex, later document update or other indexing route may have indexed it already. This is upstream migration/fulltext routing, not a reproduced MCP/CLI failure.

Evidence: [pinned producer, queue wiring, both consumers, migration state and Platform correction](baseline-v4/evidence-index.md#c8d51dc799cf46124345c82b7a48ea03da1094c03de4ffb089b45e242352857f). All fourteen literal source intervals passed verification. The complete fulltext original has since passed independent source qualification and root review; that publication adds no runtime evidence.

Next: exercise the actual Workspace-event handler with a recording producer and verify a known pre-existing milestone through search after a disposable upgrade. No product code was changed.


## REC-025. Space removal skips permission-cache cleanup

**Status:** unreachable cleanup branch established in both pinned upstream source implementations; no stale authorization decision or live deletion was observed.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` and Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, SpacePermissions dispatches a Space-derived `TxRemoveDoc` to `handleRemove`. That helper immediately returns unless the transaction is `TxCreateDoc`. The deletion branch therefore cannot reach its permission, assignment, type, whitelist and restricted-space cache cleanup through this dispatcher. A successfully deleted space can leave those entries in this middleware instance. The source observation does not establish a subsequent incorrect permission decision, a cross-workspace effect or a public MCP/CLI failure.

Evidence: [both pinned dispatchers, helper guards and transaction entrypoints](baseline-v4/evidence-index.md#6090cdfe8d808cf8757bf9acd42d9bbbb3d8279304e1057bce334ea8289509d4). All six literal intervals passed verification. This shared upstream issue is separate from the Platform Role-copy change and does not resolve its 73 held relationships.

Next: exercise the actual middleware with an explicitly supplied in-memory next middleware and a disposable Space removal transaction, then independently inspect the retained cache state. No existing workspace was deleted and no product code was changed.

## REC-026. Huly peer typing writes and subscriptions use different keys

**Status:** source-established routing disagreement in pinned Huly; current Platform uses one shared key constructor. No browser typing session or deployed presence transport was exercised.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, the communication MessageInput passes `card.peerId` to TypingPresenter. For a truthy peer ID, the writer uses `peer:<peerId>`, but the presenter subscribes using `peer<peerId>` without the colon. The presence adapter embeds those strings directly into separate workspace typing keys/prefixes. After sending, the same input clears `card._id` rather than the peer key. Ordinary contexts without a peer ID use the card ID consistently. This establishes disagreement between the actual producer and consumer paths; it does not establish an observed missing indicator, its duration or a public MCP/CLI failure.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` uses `getTypingObjectId` for the writer, clear operation and presenter, and queues the clear before the message request. Platform also changes the underlying presence implementation; no claim of transport equivalence is made.

Evidence: [actual supplied peer prop, both upstream key constructors and Huly presence adapter](baseline-v4/evidence-index.md#e62c0216e87fe2608b412da1becdbe9a3c16b7128ab58152d352061ad009cd6b). All twelve literal source intervals passed verification. The independent communication source review identified the mismatch; root traced the supplied prop and exact Huly transport strings separately.

Next: use two disposable native communication sessions with a peer-backed card to observe typing delivery and clearing, alongside a card without a peer ID. No product code was changed.

## REC-027. Huly can report success after skipping backup document chunks

**Status:** source-established success-reporting defect at the pinned Huly source; Platform changes this branch to report failure. No backup, archive, restore or data deletion was executed.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, the backup document loader retries a throwing chunk load, then logs and skips the chunk after retries are exhausted. If execution reaches normal finalization, it sets `result.result = true` without retaining that skipped-chunk failure. Consumers can therefore receive success despite missing document chunks. The workspace archive branch uses a true backup result to emit its backup-done event; database cleanup is a subsequent state. This is a source risk at that gate, not an observed archive transition or data-loss incident.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` counts exhausted document-load chunks in `processDomain`, returns false for those incomplete runs, clears affected domain hashes and avoids marking the final transaction checkpoint complete. This does not establish general backup completeness. A successful load returning fewer documents than requested is only logged; individual blob-content failures and the separate account-domain loader remain outside the new counter.

Evidence: [both pinned result branches, precise counter limits and archive consumers](baseline-v4/evidence-index.md#b0230b4f0e7d7921120bd7cadbb781b8f32847c059a228d5cc4683d62bbc67a9). All sixteen literal intervals passed verification. The independent whole-backup source review and root review agree on this bounded branch.

Next: invoke the actual backup entrypoint with disposable local storage and an injected low-level storage port that throws for one requested chunk, then inspect the returned flag and persisted manifest in Huly and Platform. Check the archive success gate without performing cleanup. Product code is unchanged.

## REC-028. Huly's outgoing calendar update skips different nonempty descriptions

**Status:** source-established conditional omission in both pinned Huly outgoing update implementations; Platform changes the predicate. No Google synchronization or deployed event update was executed.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, both `calendar.ts` and `outcomingClient.ts` require description emptiness to differ before assigning the outgoing Google event description. Two different ordinary nonempty descriptions therefore fail this condition. In these branches the existing event description stays unchanged, even if other changed fields cause an outgoing update. The markup helpers also treat a nonempty HTML string as paragraph text for this emptiness check. This case needs no GIF or unusual editor node.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` calls `shouldPushDescriptionUpdate` in both implementations. Its condition permits unequal nonempty descriptions and skips equal content or two empty values. This is distinct from REC-007's GIF emptiness dependency.

Evidence: [both outgoing branches and their actual predicates](baseline-v4/evidence-index.md#ce9ceda90abc7f61e6a5608cc2eb1915deebc34e0f5d7ef73606de29fa517f8d). All eight literal intervals passed verification. The whole calendar source review identified the old predicate; root separately traced both current Huly implementations and markup handling.

Next: exercise the actual outgoing update with two distinguishable nonempty descriptions and a supplied calendar client port, independently inspecting the requested payload. A later disposable deployed synchronization can establish end-to-end behavior. No product code changed.


## REC-029. Huly desktop can leave screen selection pending after capture failure

**Status:** source-established detached error path in the pinned Huly desktop; Platform forwards these errors to the waiting caller. No Electron app, screen permission, capture device or runtime reproduction was exercised.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, both desktop screen-selection wrappers set `wasSelected` before invoking `getUserMedia`. They attach a fulfillment-only `.then` to that capture and discard its resulting promise. A capture rejection therefore does not reject the outer selection promise. In the custom track wrapper, a missing video track throws inside that detached fulfillment callback with the same outcome. Closing the popup does not supply the missing rejection after a selection because its close callback rejects only while `wasSelected` is false.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` awaits capture inside an asynchronous callback with `try/catch` and forwards failures to the outer `reject`. Both products' renderer entrypoints import and invoke these wrappers. Earlier permission/API failures and explicit cancellation already reject in Huly; those paths are outside this finding. Platform separately changes cancellation to `AbortError`.

Evidence: [both capture implementations and their actual desktop registration](baseline-v4/evidence-index.md#11908b39e721ceb1a7e4e04d2752a1b858da01c08346c5b1b64c61f8e070c34e). All ten literal intervals passed verification. The independent desktop review identified the Huly counterpart difference; root separately traced both returned promises, their callback tails and entrypoints. This is not a reproduced deployed hang or a failure in an MCP screen-capture operation.

Next: execute each real wrapper through supplied popup/media ports, select a source, reject media acquisition or return a stream without video tracks, and inspect the returned promise. Keep successful capture, explicit cancellation and pre-selection permission failure as controls. Native Electron behavior remains a separate check. Product code is unchanged.

## REC-030. Browser analytics batch limit counts string units rather than wire bytes

**Status:** size-accounting mismatch established in both pinned upstream sources; oversized delivery or event loss has not been observed.

Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` and Huly `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` give their browser `AnalyticsCollectorProvider` a `maxBatchSizeBytes` value of 5 × 1024 × 1024, but accumulate `JSON.stringify(event).length`. JavaScript string length counts UTF-16 code units, while the serialized request body uses UTF-8. Non-ASCII event data can therefore fit the internal counter while exceeding the nominal wire-byte limit; array punctuation is also outside the per-event sum.

This concerns upstream browser analytics, not this MCP server’s aggregate telemetry. It does not establish a collector body-size configuration, rejected request, retry exhaustion or lost event. No provider was initialized and no event, timer or HTTP request was executed.

Evidence: [six exact pinned source intervals and limits](baseline-v4/evidence-index.md#d3bc54304bbd6171edee4a954eb17622f62478e8a4e842a7840ab72859d1123d). The direct production bootstrap route is separately recorded in [analytics producer source proof](baseline-v4/evidence-index.md#fe366ecbff393fac319cdaab70b8058e0acc6c22cb5759697a3ba3b7e793dd2e).

Next: exercise the actual batch helper in isolation with multibyte strings and compare the complete serialized UTF-8 body size with the named limit; then inspect the collector’s configured intake bound. Do not send oversized live requests to establish the source observation.

## REC-031. Tag editor popup can leave opposite click intents unordered

**Status:** conditional source-order suspicion in both upstream products; no native interaction or incorrect stored result has been reproduced.

In Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, `TagsPopup` immediately changes its local selection and dispatches add/remove intent. Its `TagsEditorPopup` host starts each asynchronous add/remove without awaiting earlier intent. The add helper first awaits a fresh reference query and then creates the reference; removal performs a separate `findOne`. If a rapid remove completes with no reference before the earlier add creates it, the popup has no subsequent removal queued after that add. Origin-scope guards prevent stale UI mutation but do not order these operations. Native document/attribute tag controls open this popup.

The pinned Huly popup at `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` also launches add/remove independently. This is therefore not established as a newly introduced Platform regression. Platform’s separate `Tags.svelte` host now serializes its `onToggle` operations and performs a fresh paged lookup before removal; that correction must not be generalized to every popup host. Shared-client duplicate reservations prevent only overlapping duplicate additions and are not a cross-client uniqueness guarantee.

Evidence: [exact popup, host, helper and counterpart source](baseline-v4/evidence-index.md#8e674a8ad1425febcb7fb163f945e4af05bd3bf0b53d9a08186edca3837c8cbe). The stated empty-lookup interleaving has not been executed. No browser event, database write or live product action was performed.

Next: exercise the actual popup callbacks with explicit deferred read/write ports, verify the final reference set after add/remove ordering, then separately reproduce with native controls in disposable workspaces. Retain this as a suspicion until the relevant scheduling and SDK lookup behavior are verified.

## REC-032. Platform planner popup can close after reporting a failed save

**Status:** source-established conditional close behavior in the pinned Platform native popup; no failed save or browser interaction has been reproduced.

At Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, the focused ChatMessage action opens `PlanMessagePopup`. Its `save` callback catches a rejected `createMessageToDo`, awaits `setPlatformStatus` and then resolves normally if reporting succeeds. The callback is supplied as `Card.okAction`. Card's `executeCardAction` treats a fulfilled callback as success and dispatches `close`, which the popup forwards. Thus the popup's explicit success-only close inside `save` does not prevent its Card wrapper from closing after an error.

The creation helper explicitly throws when its commit result is false, so this is relevant to a failed creation path. The finding does not establish a false success message, lost records, transaction rollback or deployed behavior. Huly's corresponding popup path is absent at the pinned tree; this does not establish absence of Huly's generic planning or reminder capabilities. No MCP/CLI operation was exercised.

Evidence: [six exact native action, popup, Card, creation and error-reporting intervals](baseline-v4/evidence-index.md#37cbef3df6cfee9d1ba2a52ce35905ac17a3672957920727f2e574f8d26af186). The conditional returned-promise path was traced in source; it was not executed.

Next: exercise the actual popup and Card together through explicit creation/status ports, reject creation while allowing error reporting to resolve, and observe close events. Keep successful creation and rejected error reporting as separate controls. A native browser check remains separate. Product code is unchanged.

## REC-033. Archived planner items consume query positions before being hidden

**Status:** conditional source limitation in Platform's planner; no incomplete deployed list has been reproduced.

At Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, the ToDo list loads at most 200 raw rows per active, inbox or done query. It then removes rows attached to archived spaces in the browser. There is no refill after this filtering. Archived rows can therefore consume the bounded result positions while later eligible rows remain outside the loaded list. The source explicitly records this limitation.

The query cap predates the new archive filtering. This finding describes their interaction, not a newly introduced cap, a complete Huly comparison or a client MCP pagination defect. No workspace query or database write was executed.

Evidence: [query limits, actual grouping and archive predicate](baseline-v4/evidence-index.md#5769e0b56409d0c1c1efe8067e510b0bb6dc2cc67519db66e617e99fa15c0feb). All five literal intervals passed verification.

Next: exercise the real list-query and grouping path with a supplied query port returning a capped mixture of archived and active-space rows, then independently query later eligible rows. A disposable native planner check is needed to establish the visible deployed consequence.

## REC-034. Huly component loader retains loading and error state after a rejected resource

**Status:** conditional defect established in pinned source; browser reproduction pending. Platform changes this behavior.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, the shared `Component` sets `loading = true` for an asynchronous resource. Its current-load rejection stores the error without clearing loading. If the component next receives a direct constructor, that branch sets the constructor but still does not reset loading or error. The template checks loading before rendering the constructor and displays the error separately. Under this sequence it can retain a spinner and the previous error instead of rendering the replacement. The native Root is an actual consumer with application loading enabled; no particular deployed application failure was induced.

Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` delegates to a loader that resets loading/error on new input, clears loading on current rejection and clears both for a direct constructor. Generation guards still reject stale asynchronous completions.

Evidence: [pinned source comparison](baseline-v4/evidence-index.md#0c5637c9d464d5ff9ee7e0bb1868b2bf6ab7a5cd5758989688ad7d4a3e34dd4b). No component, browser, resource load, build or test was executed. This is not an observed MCP/CLI failure.

Next: exercise the actual Component with a rejecting resource port, then switch to a valid constructor and inspect rendered content, spinner and error. Include successful load and stale completion controls before a disposable browser check.

## REC-035. Invitation handlers treat a no-op join as completed

**Status:** conditional source question in Platform; reachability through the normal invitation lifecycle remains unverified.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, accepting an invitation to an existing meeting awaits `joinOrCreateMeetingByInvite` and then marks the invitation accepted. The outgoing accepted-invite handler awaits the same helper and then removes the invitation. Neither branch inspects a connection outcome. The helper can return normally when the meeting is missing; its delegated `connectToMeeting` also returns normally for Finished or non-room-associated minutes before setting the current meeting. The latter conditions are new guards in this source change. If an invitation with those values reaches these branches, fulfillment can therefore lead to an accepted or removed invite without a connection.

Evidence: [pinned caller and helper trace](baseline-v4/evidence-index.md#7e36bf545e30b7a89741a953a13f3fc9a9cfbeeafb3bf87d0f749cdbf13ac7f4). No invitation, meeting, callback, browser, transaction or storage operation was executed. Lifecycle cleanup or caller filters may prevent this condition; no reachable stale invitation or user-visible failure has been established. Huly uses a different room-oriented protocol, so parity is not claimed.

Next: trace invitation visibility and cleanup when a meeting finishes or its room is removed. If reachable, exercise the actual handlers with explicit no-op join and successful join ports, inspect the resulting invitation writes, and then verify the native flow in an isolated workspace.

## REC-036. A superseded preview rejection can change the current loading state

**Status:** conditional source question in Platform; no preview failure reproduced.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, `EmbeddedPDF` aborts its previous URL-resolution request and rejects stale successful results by checking that request's signal. Its error branch ignores `AbortError`, but any other rejection sets the shared `failed` flag without checking supersession. If an older request rejects with another error while the current request is pending, the loading indicator can disappear until the current request settles. An already installed iframe takes precedence over this flag and is not hidden by this branch alone.

The native `getFileBlobUrl` resolver passes the signal to `fetch`. Whether a non-abort rejection can arrive in this ordering through that resolver remains unverified. This is not an observed deployed failure, a confirmed new regression, or an MCP defect.

Evidence: [resolver, error branch and actual rendering condition](baseline-v4/evidence-index.md#87bb1168b5cacbeb1035fa953386bf005a03b9cd6474a131dcbdc3014d8a2f23). All six source intervals passed literal verification. No resolver, callback or browser execution was run.

Next: exercise the actual component with explicit resolver promises, including old abort rejection, old non-abort rejection, current success and current failure. Trace the native fetch ordering before claiming a reachable product bug.

## REC-037. A late status-button translation can overwrite its current language

**Status:** conditional source question in Platform; no stale accessible label reproduced.

At the same Platform pin, `StatusBarButton` translates its label reactively using the current theme language. Every callback assigns `ariaLabel` directly. The actual Settings button supplies a fixed resource ID, but language changes can still start another translation. The translation implementation calls back asynchronously on a cache miss and has no caller-generation check. If an older language request completes after the current request, it can replace the accessible label with the older translation.

This requires the specified callback order; cache behavior and language loading may prevent it in a particular session. It concerns the accessible name, not a demonstrated change to click behavior or an MCP response. The tooltip follows a separate directive and is not proved stale by this finding.

Evidence: [actual Settings caller, status-button callback and asynchronous translation branch](baseline-v4/evidence-index.md#87bb1168b5cacbeb1035fa953386bf005a03b9cd6474a131dcbdc3014d8a2f23). No translation, theme change or browser execution was run.

Next: exercise the actual component and translation boundary with two language requests completed in reverse order, plus cached and ordinary-order controls; then check the native Settings button if the source case reproduces.

## REC-038. Huly continues denied backup operations into storage

**Status:** missing early return reproduced by executing both pinned method bodies with recording ports; Platform returns on denial. Deployed request admission and storage mutation were not exercised.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, `ClientSession.upload` and `clean` send an error response when `allowUpload` is false, then continue if sending that response fulfills. They still call `getOps(...).upload` or `clean`; successful completion sends another response. `getOps` uses the pipeline's low-level storage when available, and `BackupClientOps` directly delegates those operations to that storage. The session constructor derives the flag from the token's backup mode.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, both denial branches return before updating activity or acquiring the storage operation. This is a concrete control-flow difference. It does not establish that an ordinary deployed caller can reach these methods, that its pipeline exposes low-level storage, or that a denied request has changed data. This is an upstream server finding, not a reproduced defect in our MCP client.

Evidence: [both methods, mode selection and Huly storage delegation](baseline-v4/evidence-index.md#21a2a296a38ca6def4c867baeed40554a49ac31338239d410f729561522e99bc). All eight literal intervals passed verification. No socket, RPC, storage, database or product operation was executed.

The [executable method check](baseline-v4/evidence-index.md#1808fdb63b5d0676c73dce8157006c5fe402a2474131ddddc9115c987bc708c1) passed 16 cases: two products, two methods, and four response/storage outcomes. It extracts the exact pinned method text and erases TypeScript annotations. With denial and a fulfilling response port, each Huly method calls the recording operation once and sends two responses; each Platform method makes zero operation calls and sends one response. Allowed operations, response rejection and storage rejection are separate controls. A deterministic clock is injected; the original constructor, `getOps` implementation and error serializer are not executed.

An [independent rerun and extraction review](baseline-v4/evidence-index.md#aeec1b5c122d45f9b12ec8f6011ac5f02cb8e74fdf5eb5ee8ff24fb5ad05e73f) reproduced all 16 observations, matched all four method bodies to their complete pinned blobs, and refused an altered body. This proves method behavior after `allowUpload` is selected, not a reachable deployed bypass or an end-to-end backup failure.

Next: trace deployed request admission and the original operation factory separately. Keep real cleanup and document deletion outside the qualification until that route is established.

## REC-039. Huly's bulk-broadcast threshold reads a method's length

**Status:** source-established wrong-member condition in Huly; Platform fixes it. No stress run or performance regression was measured.

At Huly pin `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`, `ClientSession.broadcast(ctx, socket, tx)` tests `this.tx.length > 10000`. Here `this.tx` is the asynchronous transaction method, declared with two parameters, rather than an accumulated transaction array. The condition therefore reads a function's arity instead of the supplied batch size. The ordinary branch sends the supplied transactions in full. SessionManager is an actual caller and supplies its response array to this method.

At Platform pin `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, the condition is `tx.length > 10000`, which selects the BulkUpdate path using the supplied array. A batch of exactly 10,000 still uses the ordinary path. The source difference establishes the threshold error; it does not establish deployed batch frequency, latency, memory consumption, dropped transactions or a public MCP failure. Target Platform's separate local-model invalidation question remains REC-015.

Evidence: [method declaration, both broadcast branches and actual SessionManager callers](baseline-v4/evidence-index.md#1e9d082b70d7250ec8d41d83fc02dcd2d5d6970a41496d846cda51155a4a3d9c). All six literal intervals passed verification. No socket, transaction batch or deployed service was exercised.

Method execution: [paired threshold cases](baseline-v4/evidence-index.md#4e043728a627ac830d46c89a7eda8cfec07f6b3dba233a475c9b5c9e246632a7) run the complete pinned broadcast methods with 0, 10,000 and 10,001 transactions. The actual transaction method is included and has arity two; it is not invoked. Huly sends all supplied transactions in each case; Platform selects the bulk branch only above 10,000. The classifier and bulk-event factory are recording ports. This proves branch selection, not exact BulkUpdate semantics, persistence or performance. The [independent 12-case replay](baseline-v4/evidence-index.md#c1aab108b5a2b7e1d02f66896aef839d197f055c1792fcb4e1b2adca0e718798) matched the recorded JSON exactly with Node24.

Next: preserve the model-cache invalidation concern in REC-015; no deployed batch or performance claim is established.

## REC-040. Code-block rendering inserts a literal slash-n between content entries

Status: conditional source observation in both upstreams; native input reachability and visible failure unverified.

At the recorded Huly and Platform source pins, `CodeBlockNode.svelte` maps `node.content` to text and joins entries with the literal string `/n`. The result is passed to the Highlight component and used as fallback code text. If a code block has multiple content entries, this inserts slash-n characters between them. A single-entry block does not exercise that separator. This is shared upstream behavior, not an established defect in our MCP or evidence of Platform divergence.

Evidence: [both pinned renderer implementations](baseline-v4/evidence-index.md#311a27c909679579200b5e3b79c3f2a3a974d774edb51dfc4c3f0885b05c9537). No editor, renderer, browser or client operation was executed.

Next: establish whether supported editor/parser operations produce multiple text entries inside a code block, inspect the intended concatenation contract, then render such native content and compare the displayed text.

## REC-041. Rejected hypothesis: successful final-slot responses cause WebSocket replay

Status: disproved for the traced target client. The earlier source interpretation was wrong and is preserved as rejected evidence.

Platform admits a final slot with `remaining=0` and no `retryAfter`. Its successful response retains rate metadata. However, the socket client's retry block is nested inside `if (resp.error !== undefined)`. A successful response cannot enter that block merely because its remaining count is zero; the ordinary result path resolves the request. The earlier finding read the inner retry interval without its enclosing error predicate. Huly's client also places this retry under an error predicate.

Evidence: [enclosing conditions and normal resolution](baseline-v4/evidence-index.md#d0761d7bdb2af25850345e0872249c7f65ad49b46447a249cc209fd559ca95b9), [rejected prior interpretation](baseline-v4/evidence-index.md#a41c1433fe13c1fcd4ba0c9f0f21fbb4ba1f0d3e8074fba90f8673bb97633030). This is a source disproof, not a runtime certification of every rate-limit path. The independently recorded Huly/Platform difference in final-slot admission remains; no duplicate successful operation is established.

Method execution: [eight recorded cases](baseline-v4/evidence-index.md#061671a593617d94721a20033d37b0d67c30e6c014fb3b2613455bd8d89a6135) execute the complete pinned Huly and Platform `handleMsg` method bodies after removing TypeScript syntax. Both resolve successful ordinary responses, including `remaining=0`; both retry errors with that metadata and reject errors without it. The constructor is bypassed; explicit recording ports and a deterministic lexical clock/timer are supplied. No socket, server, parser, codec or deployed roundtrip is exercised. [Independent replay and source review](baseline-v4/evidence-index.md#6afdab71cef1f87da0e846c0498ef3f39fa45476dadb27e94b3f9ff9b6fb401d) reproduced all eight event paths and verified the extraction boundaries; an invalid-boundary control failed before replacing its output sentinel. The runner substitutes PlatformError, so rejection type/message fidelity is not established. The independent review also observed that Platform removes an ordinary rejected request from its request map, whereas Huly retains it. That method-level difference does not by itself establish a leak, reconnect replay or deployed client failure.

Next: retain the error/success distinction in consumer reviews and behavior checks. Do not carry the rejected successful-replay claim into accepted source decisions.

## REC-042. Rejected hypothesis: synchronous cached-query delivery loses the first result

Status: disproved for the traced target Platform query paths; not a bug finding.

Presentation LiveQuery assigns its active subscription record after calling the underlying query service. A synchronous first callback would be ignored by its active-record check. The actual `setClient` constructs `@hcengineering/query` LiveQuery. Its cached-query callback runs through `queueMicrotask`, and its fresh-query completion follows a promise. Both deliver after the synchronous subscription setup can assign the active record. The suspected synchronous-delivery failure therefore does not follow from these actual implementations.

Evidence: [actual producer and callback scheduling](baseline-v4/evidence-index.md#4e1eac7fa0ce18ba98ae04fe50d1b7eaecafbf0cdca7f7637d0b44e310fabd1f). This is a narrow source disproof, not runtime certification of every refresh, cancellation, pipeline callback or subscription-error path. No query was executed.

## REC-043. Unset Issue filters reach a shared null-membership contract

Status: conditional historical source difference; current Huly and Platform translator branches agree. No product defect established.

Platform's native Issue filters offer component and milestone ObjectFilters. Their selection helper represents an unset value as `undefined` locally and documents that saving and reloading produces `null`. The filter result functions produce `$in` or `$nin` arrays. Target Platform's PostgreSQL translator detects nullish members and emits `IS NULL` or `IS NOT NULL` for entirely nullish arrays; its recorded prior version used `includes(null)` and array comparisons. Target Huly already contains the same nullish and entirely nullish branches as target Platform. This is therefore not evidence of current divergence between the two products.

Evidence: [native filter route and limits](baseline-v4/evidence-index.md#d4f9d1eb04f18ef5f70b9afe8f216ed1f69ad9db4a8d9a854fa9f8cd5473d8dc), [actual paired translator source](baseline-v4/evidence-index.md#d4ead35882ff8930bc84c6305ec561f49526b8809cedb9ef16a09773595c4091). Pins are Platform prior `6fcd1b3d38faf2cc84384aa7e5850bc11b3aa9e7`, Platform target `a0f9483895740464c825fdd63b7bb95d8d7e7e9f`, and Huly target `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`. No serialized native request, active database adapter, SQL execution or result set was observed. Serialization can change `undefined` to `null`, so local values alone do not establish a changed deployed result.

Next: inspect a product-created unset filter's serialized query and independently read its results before alleging a historical membership regression. Keep the matching current translator behavior in the reconciliation inventory.

## REC-044. Color and External avatar providers reuse one model object ID

Status: duplicate registration and effective provider confirmed in both running models. No avatar rendering failure or Huly/Platform divergence established.

Both target model builders create the Color avatar provider with `GetColorUrl` and later create the External provider with `GetExternalUrl` using the same `contact.avatarProvider.Color` object ID. The avatar selector maps COLOR to that ID. The source registrations alone therefore do not prove that selecting COLOR dispatches `GetColorUrl`. Source replay and paired read-only SDK queries both select External/GetExternalUrl for that ID. That handler also calls getPersonColor, so the changed palette helper remains reachable; this does not establish broken Color rendering.

Evidence: [paired exact registrations](baseline-v4/evidence-index.md#ba5b6c303428b695480e2ee32dd435c06f64a0251a954327ad33ce80d4934456). Pins are Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` and Huly `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc`. No avatar selection, upload, provider invocation or model write was executed.

[Paired live model queries](baseline-v4/evidence-index.md#636b2adcf0b7f9e9bdb05163f30b9800939131bb311ea16cd815ac46703fd679) passed. Authentication opened normal sessions; no model or avatar mutation was requested. [Shared handlers](baseline-v4/evidence-index.md#dfb3da2bb5e6140b6dfafc515f2d7350c8d4982f824e3b446e8b0a61381733bd) distinguish helper reachability from handler identity.

Next: trace External-type producers and rendering. External type falls through to Image in the inspected selector. Correct pending Contact descriptions to name the effective handler; do not infer a rendering failure from the collision alone.

## REC-045. Our nonempty Calendar event list fails on Platform's changed Meeting identifier

Status: paired public CLI failure reproduced. Huly succeeds; Platform fails after the first ordinary Event is present. Both exact test fixtures were deleted and their absence independently verified.

The pinned client imports @hcengineering/love and queries love.mixin.Meeting during Event room enrichment. Its installed SDK resolves that property to love:mixin:Meeting. Paired authenticated hierarchy reads show Huly registering that mixin on calendar:class:Event, with no MeetingEventLink. Platform registers love:mixin:MeetingEventLink on Event and has no Meeting. Both register MeetingSchedule. The identifiers are not interchangeable in the tested models.

[Public CLI experiment and hashed inputs](baseline-v4/evidence-index.md#618f66b2bf0f6117442f5491753bec296c0dcd9195831458ab12be75976da043): both empty lists initially succeeded. The same CLI then created one private ordinary Event on each product. Fresh list calls returned one Event on Huly but exited 1 with INTEGRATION_FAILED/findAll on Platform. Fresh direct SDK reads found the exact created Event on both products. The subsequent Meeting lookup succeeded with zero matches on Huly and rejected with a missing-Meeting error on Platform. Public CLI calls use REST; the diagnostic SDK queries use WebSocket. Their results are separate evidence, not an asserted identical transport trace. The CLI's connection-error wording alone does not identify the missing class.

Client source pin: affd8ff2bfe6330badc1e5d3a4f78e76dba285ae. The archived Calendar operation/helper files were byte-compared with that pin. Root package is 0.57.0; its CLI package is 0.55.0, with executable hash in the experiment receipt. Tested deployments are Platform 0.7.445 and Huly 0.7.437, distinct from the source reconciliation pins. [Source investigation](baseline-v4/evidence-index.md#85d1fc59815cdccf7678646bb9d075c7c356e0baea555e0b01e35f217d2d035d) and [initial hierarchy probe](baseline-v4/evidence-index.md#6193373d1f7c1f4e290d0807d7fc298c43a75e6f9b0b82e48659dd5e45505a93) preserve the earlier evidence levels.

Practical consequence: an empty-calendar smoke test passes while a nonempty event list fails on tested Platform. This does not establish that event creation or deletion fails: both operations succeeded in the paired experiment. No native meeting-room composition, browser operation or arbitrary production event was changed. Authentication and event create/delete had ordinary session/trigger side effects.

Next: independently review the experiment receipt and adapt the client to the actual product model contract in a separately scoped implementation. Do not silently alias identifiers without verifying the corresponding stored fields and projections.

## REC-046. Huly retains a failed workspace pipeline initialization and leaks operation counts

Status: pinned method behavior reproduced; deployed initialization failure not induced.

Huly increments Workspace.operations and awaits getPipeline before entering the try/finally that decrements the counter. An initialization rejection leaves the count incremented and the rejected promise cached. A later with reuses that promise and rejects without calling the pipeline factory. A synchronous factory throw also leaves the counter incremented. Platform moves this work inside try/finally and clears a rejected cached promise only if it is still the same promise, allowing a later operation to retry.

Evidence: [complete pinned method execution and source hashes](baseline-v4/evidence-index.md#4e043728a627ac830d46c89a7eda8cfec07f6b3dba233a475c9b5c9e246632a7). Each product executes two consecutive operations after successful, synchronously failed, and asynchronously failed initialization. Huly's asynchronous-failure case rejects twice, calls the factory once, and ends with operations=2. Platform rejects once, retries successfully, and ends with operations=0.

Pins: Platform a0f9483895740464c825fdd63b7bb95d8d7e7e9f; Huly a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc. Constructor setup is bypassed and a pipeline factory is supplied. No storage, network, real pipeline creation or deployed failure was exercised. The [independent 12-case replay](baseline-v4/evidence-index.md#c1aab108b5a2b7e1d02f66896aef839d197f055c1792fcb4e1b2adca0e718798) matched the recorded JSON exactly with Node24. Normal-operation failure and client-specific regression are not established.

Next: trace operation-count consumers before claiming shutdown consequences beyond the two demonstrated operations.

## REC-047. Platform implements ordinary document snapshot creation that remains a no-op in Huly

Status: current pinned source behavior established; deployed creation and restoration are not yet exercised. This is a feature difference, not a demonstrated client regression.

Platform `a0f9483895740464c825fdd63b7bb95d8d7e7e9f` wires the CreateSnapshot dialog to createDocumentSnapshot. The helper re-reads the document, checks current content permission and lock state, reads collaborative markup, creates a snapshot-specific collaborative blob, and writes a DocumentSnapshot with parent, title and content. A blank name falls back to an ISO timestamp. History independently queries snapshots by parent. Restoration checks the parent and editability, creates a backup snapshot, then replaces document markup with a restoration notice. These are separate writes, without an atomic completion guarantee.

Huly `a1dd19d4f7699e8b8d9e0dbeb610c7884b6255bc` retains the unfinished creation dialog. Both products retain the native snapshot model and generic API reads of stored snapshots. Our client `affd8ff2bfe6330badc1e5d3a4f78e76dba285ae` exposes inspection operations but no snapshot-creation operation. REC-048 subsequently demonstrates that those inspection operations fail to find native snapshots; their presence is not successful readback evidence. Native History UI inspection has its own narrower limitations.

Evidence: [current source decisions and exact paired source blobs](baseline-v4/evidence-index.md#7289b8f290541098bf4a4b8f0f8e5e58f05ed0fae2f3a27d99c2f5656c60ddc5) and [independent source review](baseline-v4/evidence-index.md#f38ec11d9e4bf59dc370ec681971be92b103771a84db61fa54f305c18169b81d). This updates the existing snapshot-creation capability IDs rather than replacing broader document lifecycle mappings. Source pins differ from the retained Docker deployments, so these sources do not prove that the deployed Platform UI offers the feature.

Next: exercise native creation, independent snapshot content read, restore-with-backup, permission refusal and locked-document refusal on a deployment matching the source contract. The REC-048 SDK-created fixture does not exercise that native creation helper. No product code was changed.

## REC-048. Our document snapshot readers select the wrong parent field

Status: paired public CLI defect reproduced on Huly 0.7.437 and Platform 0.7.445. Both fixture records and uploaded collaborative blobs were removed, then independently verified absent. This is our defect against the native snapshot model shared by both products, not a Platform-only model change.

At client pin `affd8ff2bfe6330badc1e5d3a4f78e76dba285ae`, document-snapshots.ts adds an `attachedTo` intersection to the SDK type and uses that invented field in list and every ID/title/date lookup. Both pinned native TDocumentSnapshot models extend core.Doc and associate the snapshot using `parent`. Platform's new snapshot creation helper writes parent/title/content with createDoc; its History reader queries parent. It does not create an AttachedDoc collection row.

A fresh SDK read of the exact ordinary-text snapshot fixture on deployed Platform finds one record by parent and zero by the client's attachedTo selector. The stored record has no attachedTo field, extends core.Doc, and its actual collaborative content reads successfully. This rules out missing content and an empty-workspace smoke-test explanation for that selector mismatch. The fixture was created through the SDK with native fields, not through browser controls or the new snapshot helper. Source pins remain distinct from deployment versions.

Evidence: [paired pinned field/selector source facts](baseline-v4/evidence-index.md#ceb4345d2306d294091e1ddccdc72a845807efdd6c4f131cda1d4ac41fe0a813), [Platform independent SDK read](baseline-v4/evidence-index.md#1d02deb3c0f6fc1cd911c0af6a53cd52bfcc683d4613fed5f7085f47dbf75fb9). [Paired public CLI experiment and hashed results](baseline-v4/evidence-index.md#77b6c7760cade0894c0ac81aa07939976318973d94fd76fb6a075ed2962bc1cd) proves the same result on both deployments. The ordinary document control succeeds; snapshot list returns zero/total zero; snapshot get by the exact created ID fails with not-found. Fresh SDK sessions find one record by parent, zero by attachedTo, and read the ordinary snapshot content successfully. Cleanup independently confirms zero fixture records and no uploaded content blob. The archived CLI hash and matching pinned operation/helper source files are recorded. MCP, title/date locators, browser creation and restore were not executed. No product fix has been made. Ordinary document reads, native snapshot storage and other snapshot-related workflows are separate contracts.
