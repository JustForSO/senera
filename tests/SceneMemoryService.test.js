import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import {
  SceneMemoryRepository,
  SceneMemoryService
} from "../src/index.js";
import { parseXmlRoot } from "./helpers/XmlTestUtils.js";
import { ControlPanelSceneDocument } from "./spatialMemory/fixtures/ControlPanelScene.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const projectRoot = process.cwd();
const memoryDir = ".memory/testSceneMemoryService";
const absoluteMemoryDir = resolve(projectRoot, memoryDir);
await rm(absoluteMemoryDir, { recursive: true, force: true });

try {
  await runCase("persists scenes into .memory and builds a shared runtime summary", async () => {
    const repository = new SceneMemoryRepository({
      projectRoot,
      memoryDir
    });
    const service = SceneMemoryService.create({
      repository,
      defaultSessionId: "test-session",
      snapshotOnWrite: true
    });

    const stored = await service.createSceneFromDocument({
      document: ControlPanelSceneDocument
    });
    const context = await service.buildRuntimeContext({
      sessionId: "test-session"
    });
    const sceneContextXml = await service.buildSceneContextXml({
      sessionId: "test-session"
    });
    const sceneContext = parseXmlRoot(sceneContextXml, "scene_context", {
      projectRoot
    });

    assert.equal(stored.sceneId, "ControlPanel");
    assert.equal(stored.session.activeSceneId, "ControlPanel");
    assert.equal(stored.session.focusObjectId, "Ref#Power");
    assert.ok(stored.session.sceneIds.includes("ControlPanel"));
    assert.equal(context.activeScene?.sceneId, "ControlPanel");
    assert.equal(context.activeScene?.stats.objectCount, 10);
    assert.match(context.summary, /Shared structured memory session "test-session"/);
    assert.equal(sceneContext.session?.active_scene_id, "ControlPanel");
    assert.equal(sceneContext.session?.focus_object_id, "Ref#Power");
  });

  await runCase("updates session focus through structured object selection and appends validated events", async () => {
    const repository = new SceneMemoryRepository({
      projectRoot,
      memoryDir
    });
    const service = SceneMemoryService.create({
      repository,
      defaultSessionId: "test-session",
      snapshotOnWrite: false
    });

    const selection = await service.selectObjects({
      sceneId: "ControlPanel",
      mode: "offset",
      anchorRef: "Ref#Power",
      direction: "Right",
      distance: 40
    }, {
      sessionId: "test-session"
    });
    const appended = await service.appendEvents({
      sceneId: "ControlPanel",
      events: [
        {
          id: "Event#PortActive",
          type: "StateChange",
          time: "2026-04-01T09:00:06Z",
          targetId: "Ref#Port",
          targetIds: ["Ref#Port"],
          summary: "Output port became active.",
          stateChanges: [
            {
              objectId: "Ref#Port",
              property: "state",
              nextValue: "active"
            }
          ]
        }
      ]
    }, {
      sessionId: "test-session"
    });
    const session = await service.getSession("test-session");

    assert.equal(selection.hits[0]?.objectId, "Ref#Fuse");
    assert.equal(session.focusObjectId, "Ref#Fuse");
    assert.equal(appended.appendedCount, 1);
    assert.equal(appended.totalEventCount, 5);
  });

  console.log("All scene memory service checks passed.");
} finally {
  await rm(absoluteMemoryDir, { recursive: true, force: true });
}
