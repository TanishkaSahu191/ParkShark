import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mat } from "./materials";
import { SLOTS, BIKE_SIGNS, RACK_PADS } from "./world";
import { Sign } from "./Sign";
import { useBikesStore } from "@/store/useBikesStore";
import { useSessionStore } from "@/store/useSessionStore";
import { subscribeToStands } from "@/services/standsService";
import { createLowPolyBicycleGeometry } from "./BicycleGeometry";
import { StandLiveQrScreens } from "./StandLiveQrScreens";
import type { StandStatus } from "@/data/stands";

const COLS = 10;
const CELL_W = 320;
const CELL_H = 144;
const LABEL_PROXIMITY_METERS = 10.5;

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Stand number placard atlas (stand number + section ONLY — never carries a QR code).
 */
function makeStandLabelAtlas(labels: string[]) {
  const rows = Math.ceil(labels.length / COLS);
  const canvas = document.createElement("canvas");
  canvas.width = COLS * CELL_W;
  canvas.height = rows * CELL_H;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  if (!g) return { tex, rows };

  g.fillStyle = "#0b192c";
  g.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < labels.length; i++) {
    const label = labels[i] ?? "";
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx0 = col * CELL_W + 8;
    const cy0 = row * CELL_H + 8;
    const cardW = CELL_W - 16;
    const cardH = CELL_H - 16;

    // Frosted card body
    drawRoundedBox(g, cx0, cy0, cardW, cardH, 12);
    g.fillStyle = "#f8fafc";
    g.fill();
    g.strokeStyle = "#94a3b8";
    g.lineWidth = 2;
    g.stroke();

    // Header band
    g.save();
    drawRoundedBox(g, cx0, cy0, cardW, 28, 12);
    g.clip();
    g.fillStyle = "#0f172a";
    g.fillRect(cx0, cy0, cardW, 28);
    g.fillStyle = "#38bdf8";
    g.fillRect(cx0, cy0 + 25, cardW, 3);
    g.restore();

    const building = label.startsWith("AB1") ? "AB1" : label.startsWith("AB2") ? "AB2" : "AB3";
    g.fillStyle = "#e2e8f0";
    g.font = "bold 12px sans-serif";
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText("VIT SMART RACK", cx0 + 14, cy0 + 13);

    g.fillStyle = "#38bdf8";
    g.font = "bold 11px sans-serif";
    g.textAlign = "right";
    g.fillText(`${building} ROW`, cx0 + cardW - 14, cy0 + 13);

    // Large crisp stand number
    g.fillStyle = "#0f172a";
    g.font = "900 44px monospace, sans-serif";
    g.textAlign = "center";
    g.fillText(label, cx0 + cardW / 2, cy0 + 70);

    // Helper caption
    g.fillStyle = "#475569";
    g.font = "bold 12px sans-serif";
    g.fillText("Walk Near for Live QR Code", cx0 + cardW / 2, cy0 + 108);
  }

  tex.needsUpdate = true;
  return { tex, rows };
}

/**
 * Thicker brushed-silver U-hoop rack geometry with curved arch & base mounting flanges.
 */
function createRackHoopGeometry(): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const halfW = 0.24;
  const h = 0.78;
  const r = 0.14;

  path.add(
    new THREE.LineCurve3(
      new THREE.Vector3(-halfW, 0.05, 0),
      new THREE.Vector3(-halfW, h, 0)
    )
  );
  path.add(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-halfW, h, 0),
      new THREE.Vector3(-halfW, h + r, 0),
      new THREE.Vector3(-halfW + r, h + r, 0)
    )
  );
  path.add(
    new THREE.LineCurve3(
      new THREE.Vector3(-halfW + r, h + r, 0),
      new THREE.Vector3(halfW - r, h + r, 0)
    )
  );
  path.add(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(halfW - r, h + r, 0),
      new THREE.Vector3(halfW, h + r, 0),
      new THREE.Vector3(halfW, h, 0)
    )
  );
  path.add(
    new THREE.LineCurve3(
      new THREE.Vector3(halfW, h, 0),
      new THREE.Vector3(halfW, 0.05, 0)
    )
  );

  // Thick 0.048m radius steel pipe (~9.6cm outer diameter) for clear 3D silhouette
  const tubeGeo = new THREE.TubeGeometry(path, 28, 0.048, 10, false);

  // Mid horizontal lock cross-bar with real depth
  const midBar = new THREE.CylinderGeometry(0.032, 0.032, halfW * 2 - 0.06, 8);
  midBar.rotateZ(Math.PI / 2);
  midBar.translate(0, 0.52, 0);

  // Base steel anchor plates on the concrete pad
  const leftFlange = new THREE.CylinderGeometry(0.085, 0.095, 0.04, 10);
  leftFlange.translate(-halfW, 0.06, 0);
  const rightFlange = new THREE.CylinderGeometry(0.085, 0.095, 0.04, 10);
  rightFlange.translate(halfW, 0.06, 0);

  const merged = BufferGeometryUtils.mergeGeometries(
    [tubeGeo, midBar, leftFlange, rightFlange],
    false
  );
  merged.computeVertexNormals();
  tubeGeo.dispose();
  midBar.dispose();
  leftFlange.dispose();
  rightFlange.dispose();
  return merged;
}

const dummy = new THREE.Object3D();

export function BikeRacks() {
  const built = useMemo(() => {
    const { tex, rows } = makeStandLabelAtlas(SLOTS.map((s) => s.id));
    const texW = COLS * CELL_W;
    const texH = rows * CELL_H;
    const plateGeo = new THREE.PlaneGeometry(0.76, 0.34);
    const uvRect = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS.length * 4), 4);
    for (let i = 0; i < SLOTS.length; i++) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const u0 = (col * CELL_W) / texW;
      const uSize = CELL_W / texW;
      const vSize = CELL_H / texH;
      const v0 = 1 - ((row + 1) * CELL_H) / texH;
      uvRect.setXYZW(i, u0, v0, uSize, vSize);
    }
    plateGeo.setAttribute("uvRect", uvRect);

    const faceMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    faceMat.customProgramCacheKey = () => "bike-slot-label-atlas-v2";
    faceMat.polygonOffset = true;
    faceMat.polygonOffsetFactor = -2;
    faceMat.polygonOffsetUnits = -2;
    faceMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <uv_pars_vertex>",
          "#include <uv_pars_vertex>\nattribute vec4 uvRect;\nvarying vec4 vUvRect;\n",
        )
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvUvRect = uvRect;\n");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <uv_pars_fragment>",
          "#include <uv_pars_fragment>\nvarying vec4 vUvRect;\n",
        )
        .replace(
          "#include <map_fragment>",
          `#ifdef USE_MAP
            vec2 atlasUv = vUvRect.xy + vMapUv * vUvRect.zw;
            vec4 sampledDiffuseColor = texture2D(map, atlasUv);
            diffuseColor *= sampledDiffuseColor;
          #endif`,
        );
    };

    const backMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25 });
    const plates = new THREE.InstancedMesh(plateGeo, faceMat, SLOTS.length);
    const backs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      backMat,
      SLOTS.length,
    );

    // Thicker silver steel 3D hoops (150 instances)
    const hoopGeo = createRackHoopGeometry();
    const hoops = new THREE.InstancedMesh(hoopGeo, mat.rackSteel, SLOTS.length);

    // Short status stanchions + glowing colored LED status markers
    const markerPosts = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.036, 0.042, 1, 8),
      mat.metal,
      SLOTS.length,
    );
    const statusLedMat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      toneMapped: false,
    });
    const statusLeds = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.095, 0.09, 14),
      statusLedMat,
      SLOTS.length,
    );

    // Instanced low-poly bicycles on occupied slots
    const bicycleGeo = createLowPolyBicycleGeometry();
    const bicycleMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.45,
    });
    const bicycles = new THREE.InstancedMesh(bicycleGeo, bicycleMat, SLOTS.length);

    for (const mesh of [plates, backs, hoops, markerPosts, statusLeds, bicycles]) {
      mesh.frustumCulled = false;
      mesh.castShadow = mesh === hoops || mesh === bicycles;
      mesh.receiveShadow = true;
    }

    SLOTS.forEach((slot, i) => {
      const markerZ = slot.z + slot.face * 0.44;
      const rotY = slot.face === 1 ? 0 : Math.PI;

      // Proximity stand number labels start hidden until player walks within ~10m
      dummy.position.set(slot.x, 1.24, markerZ);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.updateMatrix();
      plates.setMatrixAt(i, dummy.matrix);

      // Compact backing badge frame (nested inside live QR bezel when near)
      dummy.position.set(slot.x, 1.24, markerZ - slot.face * 0.018);
      dummy.scale.set(0.76, 0.34, 0.03);
      dummy.updateMatrix();
      backs.setMatrixAt(i, dummy.matrix);

      // Thicker brushed silver U-hoop centered slightly behind front wheel
      dummy.position.set(slot.x, 0, slot.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hoops.setMatrixAt(i, dummy.matrix);

      // Front status post rising cleanly from the concrete pad
      dummy.position.set(slot.x, 0.54, markerZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.0, 1);
      dummy.updateMatrix();
      markerPosts.setMatrixAt(i, dummy.matrix);

      // Colored status puck mounted cleanly on top of the front post (clearly visible)
      dummy.position.set(slot.x, 1.02, markerZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      statusLeds.setMatrixAt(i, dummy.matrix);

      // Bicycles start hidden until occupied
      dummy.position.set(0, -10, 0);
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bicycles.setMatrixAt(i, dummy.matrix);
    });

    for (const mesh of [plates, backs, hoops, markerPosts, statusLeds, bicycles]) {
      mesh.instanceMatrix.needsUpdate = true;
    }

    return {
      tex,
      faceMat,
      backMat,
      statusLedMat,
      plates,
      backs,
      hoops,
      hoopGeo,
      markerPosts,
      statusLeds,
      plateGeo,
      bicycles,
      bicycleGeo,
      bicycleMat,
    };
  }, []);

  // Real-time Firestore subscription on mount
  useEffect(() => {
    const unsubscribe = subscribeToStands();
    return () => unsubscribe();
  }, []);

  const standsData = useBikesStore((s) => s.stands);
  const selectedStandId = useBikesStore((s) => s.selectedStandId);
  const playerPosition = useBikesStore((s) => s.playerPosition);
  const selectStand = useBikesStore((s) => s.selectStand);
  const heatmapMode = useBikesStore((s) => s.heatmapMode);
  const standUsageCounts = useBikesStore((s) => s.standUsageCounts);
  const activeSession = useSessionStore((s) => s.activeSession);

  // Track previous color keys per slot so ONLY changed instances update
  const prevColorKeys = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const colAvailable = new THREE.Color("#22c55e");   // green = free
    const colOccupied = new THREE.Color("#ef4444");    // red = occupied
    const colReserved = new THREE.Color("#eab308");    // yellow = reserved
    const colMaintenance = new THREE.Color("#6b7280"); // grey = out of service
    const colSelected = new THREE.Color("#38bdf8");    // soft cyan target highlight

    let hasChanges = false;

    SLOTS.forEach((slot, i) => {
      const stand = standsData.find((s) => s.id === slot.id);
      const status = stand?.status || "available";
      const isSelected = slot.id === selectedStandId;
      const isUserStand = activeSession?.standId === slot.id;
      const usage = standUsageCounts[slot.id] || 25;
      const key = `${heatmapMode ? "heat" : "norm"}-${status}-${isSelected ? "sel" : "norm"}-${isUserStand ? "user" : "other"}-${usage}`;

      if (prevColorKeys.current.get(slot.id) !== key) {
        prevColorKeys.current.set(slot.id, key);

        if (heatmapMode) {
          const ratio = Math.max(0, Math.min(1, usage / 100));
          const col = new THREE.Color();
          if (ratio < 0.3) {
            col.lerpColors(new THREE.Color("#0284c7"), new THREE.Color("#10b981"), ratio / 0.3);
          } else if (ratio < 0.65) {
            col.lerpColors(new THREE.Color("#10b981"), new THREE.Color("#f59e0b"), (ratio - 0.3) / 0.35);
          } else {
            col.lerpColors(new THREE.Color("#f59e0b"), new THREE.Color("#ef4444"), (ratio - 0.65) / 0.35);
          }
          built.backs.setColorAt(i, col);
          built.statusLeds.setColorAt(i, col);
        } else {
          const statusCol =
            status === "occupied"
              ? colOccupied
              : status === "reserved"
                ? colReserved
                : status === "maintenance"
                  ? colMaintenance
                  : colAvailable;

          const badgeCol = isSelected
            ? colSelected
            : isUserStand
              ? new THREE.Color("#10b981")
              : statusCol;

          built.backs.setColorAt(i, badgeCol);
          built.statusLeds.setColorAt(i, statusCol);
        }
        hasChanges = true;
      }
    });

    if (hasChanges) {
      if (built.backs.instanceColor) built.backs.instanceColor.needsUpdate = true;
      if (built.statusLeds.instanceColor) built.statusLeds.instanceColor.needsUpdate = true;
    }
  }, [
    built.backs,
    built.statusLeds,
    standsData,
    selectedStandId,
    activeSession,
    heatmapMode,
    standUsageCounts,
  ]);

  // Show low-poly bicycle model ONLY on occupied slots (or the student's active locked stand)
  useEffect(() => {
    const colDefaultBike = new THREE.Color("#2563eb");
    const colUserBike = new THREE.Color("#10b981");

    SLOTS.forEach((slot, i) => {
      const stand = standsData.find((s) => s.id === slot.id);
      const isOccupied = stand?.status === "occupied";
      const isUserStand = activeSession?.standId === slot.id;

      if (isOccupied || isUserStand) {
        dummy.position.set(slot.x, 0.05, slot.z);
        dummy.rotation.set(0, slot.face === 1 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        built.bicycles.setMatrixAt(i, dummy.matrix);

        built.bicycles.setColorAt(i, isUserStand ? colUserBike : colDefaultBike);
      } else {
        dummy.position.set(0, -10, 0);
        dummy.scale.set(0.0001, 0.0001, 0.0001);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        built.bicycles.setMatrixAt(i, dummy.matrix);
      }
    });

    built.bicycles.instanceMatrix.needsUpdate = true;
    if (built.bicycles.instanceColor) {
      built.bicycles.instanceColor.needsUpdate = true;
    }
  }, [built.bicycles, standsData, activeSession]);

  // Proximity-based stand label visibility (~10 metres around the student)
  const nearStatesRef = useRef<boolean[]>(new Array(SLOTS.length).fill(false));
  const tickRef = useRef(0);

  useFrame(() => {
    tickRef.current += 1;
    if (tickRef.current % 6 !== 0) return;

    const px = playerPosition.x;
    const pz = playerPosition.z;
    let matrixChanged = false;

    for (let i = 0; i < SLOTS.length; i++) {
      const slot = SLOTS[i];
      const dist = Math.hypot(slot.x - px, slot.z - pz);
      const isNear =
        dist <= LABEL_PROXIMITY_METERS ||
        slot.id === selectedStandId ||
        slot.id === activeSession?.standId;

      if (isNear !== nearStatesRef.current[i]) {
        nearStatesRef.current[i] = isNear;
        const markerZ = slot.z + slot.face * 0.44;
        const rotY = slot.face === 1 ? 0 : Math.PI;

        dummy.position.set(slot.x, 1.24, markerZ);
        dummy.rotation.set(0, rotY, 0);
        if (isNear) {
          dummy.scale.set(1, 1, 1);
        } else {
          dummy.scale.set(0.0001, 0.0001, 0.0001);
        }
        dummy.updateMatrix();
        built.plates.setMatrixAt(i, dummy.matrix);
        matrixChanged = true;
      }
    }

    if (matrixChanged) {
      built.plates.instanceMatrix.needsUpdate = true;
    }
  });

  // Determine nearest stand within 3m when nothing is explicitly selected so target outline helps aiming
  const targetedStand = useMemo(() => {
    if (selectedStandId) {
      return standsData.find((s) => s.id === selectedStandId) || null;
    }
    let bestStand = null;
    let bestDist = 3.2;
    for (const s of standsData) {
      if (s.status !== "available") continue;
      const d = Math.hypot(s.position.x - playerPosition.x, s.position.z - playerPosition.z);
      if (d < bestDist) {
        bestDist = d;
        bestStand = s;
      }
    }
    return bestStand;
  }, [standsData, selectedStandId, playerPosition]);

  const userStandSlot = activeSession
    ? SLOTS.find((s) => s.id === activeSession.standId)
    : null;

  const gridPx = Math.round(playerPosition.x);
  const gridPz = Math.round(playerPosition.z);

  const nearbyQrSlots = useMemo(() => {
    const withDist = SLOTS.map((slot) => ({
      slot,
      dist: Math.hypot(slot.x - gridPx, slot.z - gridPz),
    }))
      .filter(({ slot, dist }) => dist <= LABEL_PROXIMITY_METERS || slot.id === selectedStandId)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 8)
      .map((entry) => entry.slot);
    return withDist;
  }, [gridPx, gridPz, selectedStandId]);

  const standStatusMap = useMemo(() => {
    const map: Record<string, StandStatus> = {};
    for (const s of standsData) {
      map[s.id] = s.status;
    }
    return map;
  }, [standsData]);

  const handlePointerDown = (e: any) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && e.instanceId < SLOTS.length) {
      const slot = SLOTS[e.instanceId];
      if (slot) {
        selectStand(slot.id);
      }
    }
  };

  useEffect(
    () => () => {
      built.tex.dispose();
      built.faceMat.dispose();
      built.backMat.dispose();
      built.statusLedMat.dispose();
      built.plateGeo.dispose();
      built.hoopGeo.dispose();
      built.plates.geometry.dispose();
      built.backs.geometry.dispose();
      built.hoops.geometry.dispose();
      built.markerPosts.geometry.dispose();
      built.statusLeds.geometry.dispose();
      built.bicycleGeo.dispose();
      built.bicycleMat.dispose();
      built.plates.dispose();
      built.backs.dispose();
      built.hoops.dispose();
      built.markerPosts.dispose();
      built.statusLeds.dispose();
      built.bicycles.dispose();
    },
    [built],
  );

  return (
    <group>
      {/* Concrete / Paved Pads under each stand row so racks stand out clearly from grass */}
      {RACK_PADS.map((pad) => (
        <group key={pad.id} position={[pad.x, 0, pad.z]}>
          {/* Main paved concrete slab */}
          <mesh position={[0, 0.025, 0]} material={mat.rackPad} receiveShadow>
            <boxGeometry args={[pad.w, 0.05, pad.d]} />
          </mesh>
          {/* Outer steel curb trim */}
          <mesh position={[0, 0.02, 0]} material={mat.rackPadTrim} receiveShadow>
            <boxGeometry args={[pad.w + 0.3, 0.04, pad.d + 0.3]} />
          </mesh>
          {/* Center aisle walkway stripe */}
          <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat.concrete}>
            <planeGeometry args={[pad.w - 0.6, 1.3]} />
          </mesh>
        </group>
      ))}

      <primitive object={built.plates} />
      <primitive object={built.backs} onPointerDown={handlePointerDown} />
      <primitive object={built.hoops} onPointerDown={handlePointerDown} />
      <primitive object={built.markerPosts} />
      <primitive object={built.statusLeds} onPointerDown={handlePointerDown} />
      <primitive object={built.bicycles} />

      {/* Live 30s Rotating QR Display Screens mounted on nearby individual stands */}
      <StandLiveQrScreens
        nearbySlots={nearbyQrSlots}
        standStatuses={standStatusMap}
        selectedStandId={selectedStandId}
      />

      {/* Soft Glowing Outline Highlight on Targeted / Selected Stand */}
      {targetedStand && (
        <group position={[targetedStand.position.x, 0, targetedStand.position.z]}>
          {/* Glowing base outline pad border */}
          <mesh position={[0, 0.062, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.42, 0.56, 28]} />
            <meshBasicMaterial
              color="#38bdf8"
              side={THREE.DoubleSide}
              transparent
              opacity={0.78}
              depthWrite={false}
            />
          </mesh>
          {/* Translucent vertical glow frame */}
          <mesh position={[0, 0.52, 0]}>
            <boxGeometry args={[0.76, 1.02, 1.08]} />
            <meshBasicMaterial
              color="#38bdf8"
              wireframe
              transparent
              opacity={0.45}
            />
          </mesh>
          {/* Overhead soft beacon */}
          <mesh position={[0, 1.95, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.2, 0.42, 6]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0284c7"
              emissiveIntensity={1.3}
              roughness={0.2}
            />
          </mesh>
          <pointLight position={[0, 1.8, 0]} color="#38bdf8" intensity={1.8} distance={5} />
        </group>
      )}

      {/* User's Active Locked Stand Highlight */}
      {userStandSlot && (
        <group position={[userStandSlot.x, 2.3, userStandSlot.z]}>
          <mesh rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.28, 0.62, 8]} />
            <meshStandardMaterial
              color="#10b981"
              emissive="#059669"
              emissiveIntensity={2.8}
              roughness={0.1}
            />
          </mesh>
          <mesh position={[0, -0.45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.42, 0.62, 24]} />
            <meshBasicMaterial color="#34d399" side={THREE.DoubleSide} transparent opacity={0.85} />
          </mesh>
          <pointLight color="#10b981" intensity={3.5} distance={8} />
        </group>
      )}

      {BIKE_SIGNS.map((sign) => (
        <Sign
          key={sign.code}
          title={sign.title}
          subtitle={sign.subtitle}
          position={[sign.x, 2.5, sign.z]}
          width={6.4}
        />
      ))}
    </group>
  );
}
