import assert from "node:assert/strict";

import {
  SceneRuntimeIndex,
  compileSceneMemoryFromDocument,
  compileSceneMemoryFromEventFlow,
  compileSceneMemoryFromText,
  exportSceneToSvgString,
  importSceneFromSvg,
  parseEventFlowTextToRecords
} from "../src/index.js";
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

await runCase("compiles a scene document into scene memory without any UI dependencies", async () => {
  const memory = compileSceneMemoryFromDocument(ControlPanelSceneDocument);

  assert.equal(memory.scene.sceneId, "ControlPanel");
  assert.equal(memory.scene.objects.length, 10);
  assert.equal(memory.scene.relations.length, 4);
  assert.equal(memory.events.length, 4);
  assert.equal(memory.scene.runtime?.spatial?.defaultOffsetDistance, 40);
  assert.ok(memory.scene.objects.some((sceneObject) => sceneObject.id === "Ref#PowerToFusePath"));
});

await runCase("indexes spatial objects, relations, and events inside the main project runtime", async () => {
  const runtimeIndex = new SceneRuntimeIndex(compileSceneMemoryFromDocument(ControlPanelSceneDocument));

  assert.equal(runtimeIndex.searchObjects("power switch")[0]?.objectId, "Ref#Power");
  assert.ok(runtimeIndex.getNeighborIds("Ref#Power").includes("Ref#Fuse"));
  assert.equal(runtimeIndex.getEventsForObject("Ref#Power")[0]?.id, "Event#PowerToggle");
  assert.deepEqual(
    {
      objectCount: runtimeIndex.getStats().objectCount,
      relationCount: runtimeIndex.getStats().relationCount,
      eventCount: runtimeIndex.getStats().eventCount
    },
    {
      objectCount: 10,
      relationCount: 4,
      eventCount: 4
    }
  );
});

await runCase("supports structured spatial and event retrieval through runtime indexes", async () => {
  const memory = compileSceneMemoryFromDocument(ControlPanelSceneDocument);
  const runtimeIndex = new SceneRuntimeIndex(memory);
  const offsetLookup = runtimeIndex.findObjectsAtOffset("Ref#Power", "Right", 40);
  const matchedEvents = runtimeIndex.getEventsForObject("Ref#Power");

  assert.equal(offsetLookup?.hits[0]?.id, "Ref#Fuse");
  assert.equal(matchedEvents[0]?.id, "Event#PowerToggle");
});

await runCase("compiles event flows from structured records and free text", async () => {
  const structuredMemory = compileSceneMemoryFromEventFlow({
    sceneId: "CompiledFlow",
    records: [
      { time: "2026-04-01T09:00:00Z", subject: "UserA", action: "triggers", object: "CommandX" },
      { time: "2026-04-01T09:00:03Z", subject: "ModuleB", action: "requests", object: "ServiceC" },
      { time: "2026-04-01T09:00:04Z", subject: "ServiceC", action: "returns", stateValue: "error" },
      { time: "2026-04-01T09:00:05Z", subject: "ModuleB", action: "enters", stateValue: "retry" },
      { time: "2026-04-01T09:00:08Z", subject: "System", action: "raises", object: "AlertE" }
    ]
  });

  assert.equal(structuredMemory.scene.sceneId, "CompiledFlow");
  assert.ok(structuredMemory.scene.objects.some((sceneObject) => sceneObject.id === "Ref#ServiceC"));
  assert.equal(structuredMemory.events[2]?.stateChanges[0]?.nextValue, "error");

  const text = [
    "09:00 UserA triggers CommandX",
    "09:00:03 ModuleB requests ServiceC",
    "09:00:04 ServiceC returns error",
    "09:00:05 ModuleB enters retry",
    "09:00:08 System raises AlertE"
  ].join("\n");
  const records = parseEventFlowTextToRecords({ text });
  const textMemory = compileSceneMemoryFromText({ sceneId: "TextCompiledFlow", text });
  const textRuntimeIndex = new SceneRuntimeIndex(textMemory);

  assert.equal(records.length, 5);
  assert.equal(records[1]?.subject, "ModuleB");
  assert.equal(records[1]?.object, "ServiceC");
  assert.equal(textRuntimeIndex.searchObjects("ServiceC")[0]?.objectId, "Ref#ServiceC");
});

await runCase("imports SVG into Spatial IR and exports scene projections back to SVG", async () => {
  const scene = importSceneFromSvg(
    [
      "<svg width=\"240\" height=\"160\" viewBox=\"0 0 240 160\">",
      "  <rect id=\"nodeA\" x=\"40\" y=\"24\" width=\"60\" height=\"40\" fill=\"#0f172a\" data-label=\"Node A\" />",
      "  <circle id=\"nodeB\" cx=\"170\" cy=\"60\" r=\"22\" stroke=\"#22c55e\" data-role=\"Indicator\" />",
      "</svg>"
    ].join("\n"),
    { sceneId: "ImportedSvgScene" }
  );
  const svg = exportSceneToSvgString(scene);

  assert.equal(scene.sceneId, "ImportedSvgScene");
  assert.equal(scene.objects.length, 2);
  assert.match(svg, /<svg /);
  assert.match(svg, /data-label="Node A"/);
  assert.match(svg, /data-role="Indicator"/);
});

console.log("All spatial memory checks passed.");
