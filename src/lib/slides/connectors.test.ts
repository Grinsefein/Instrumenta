import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SlideElement } from '../types.ts';
import {
  computeElbowPoints,
  detachConnectorsFromDeleted,
  findNearestPort,
  getElementPorts,
  resolveConnector,
} from './connectors.ts';

const boxA: SlideElement = {
  id: 'a',
  type: 'shape',
  shape: 'rect',
  x: 100,
  y: 100,
  w: 100,
  h: 60,
  rotation: 0,
  z: 1,
  style: {},
};

const boxB: SlideElement = {
  id: 'b',
  type: 'shape',
  shape: 'rect',
  x: 360,
  y: 220,
  w: 120,
  h: 80,
  rotation: 0,
  z: 2,
  style: {},
};

describe('smart magnetic connectors', () => {
  it('computes rotation-aware perimeter ports', () => {
    const ports = getElementPorts(boxA);
    assert.equal(ports.length, 4);
    const east = ports.find((p) => p.port === 'e')!;
    assert.equal(east.x, 200);
    assert.equal(east.y, 130);

    const rotated = getElementPorts({ ...boxA, rotation: 90 });
    const rotEast = rotated.find((p) => p.port === 'e')!;
    // Rotating 90deg clockwise maps local (+hw, 0) -> (cx, cy + hw)
    assert.ok(Math.abs(rotEast.x - 150) < 0.01);
    assert.ok(Math.abs(rotEast.y - 180) < 0.01);
  });

  it('snaps to the nearest port within snapRadius', () => {
    const snap = findNearestPort({ x: 208, y: 132 }, [boxA, boxB], new Set(), 22);
    assert.ok(snap);
    assert.equal(snap.elementId, 'a');
    assert.equal(snap.port, 'e');

    const miss = findNearestPort({ x: 280, y: 130 }, [boxA, boxB], new Set(), 22);
    assert.equal(miss, null);
  });

  it('re-routes dynamically when connected shapes move', () => {
    const conn: SlideElement = {
      id: 'c1',
      type: 'connector',
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      rotation: 0,
      z: 3,
      connector: {
        route: 'elbow',
        start: { elementId: 'a', port: 'e' },
        end: { elementId: 'b', port: 'w' },
        endArrow: 'arrow',
      },
      style: {},
    };
    const r1 = resolveConnector(conn, [boxA, boxB]);
    assert.equal(r1.start.x, 200);
    assert.equal(r1.end.x, 360);

    const movedB = { ...boxB, x: 500, y: 300 };
    const r2 = resolveConnector(conn, [boxA, movedB]);
    assert.equal(r2.end.x, 500);
    assert.equal(r2.end.y, 340);

    const elbow = computeElbowPoints(r2.start, r2.end, 'e', 'w');
    assert.ok(elbow.length >= 4);
  });

  it('detaches endpoints cleanly when a connected shape is deleted', () => {
    const conn: SlideElement = {
      id: 'c1',
      type: 'connector',
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      rotation: 0,
      z: 3,
      connector: {
        route: 'straight',
        start: { elementId: 'a', port: 'e' },
        end: { elementId: 'b', port: 'w' },
      },
      style: {},
    };
    const after = detachConnectorsFromDeleted([boxA, boxB, conn], new Set(['b']));
    assert.equal(after.length, 2);
    const updatedConn = after.find((e) => e.id === 'c1')!;
    assert.equal(updatedConn.connector?.start.elementId, 'a');
    assert.equal(updatedConn.connector?.end.elementId, undefined);
    assert.equal(updatedConn.connector?.end.x, 360);
    assert.equal(updatedConn.connector?.end.y, 260);
  });
});
