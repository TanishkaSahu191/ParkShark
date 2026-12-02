import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { colored, mat } from "./materials";
import { useAuthStore } from "@/store/useAuthStore";
import {
  PRESENCE_MAX_DISTANCE,
  PRESENCE_MAX_RENDERED,
  selectVisibleRemotePeers,
  usePresenceStore,
  type PresenceEntry,
} from "@/store/usePresenceStore";

// Shared lightweight geometries across all remote students (no per-avatar allocations)
function createAvatarGeometries() {
  return {
    torso: new THREE.BoxGeometry(0.44, 0.54, 0.23),
    head: new THREE.SphereGeometry(0.155, 14, 12),
    hair: new THREE.SphereGeometry(0.165, 12, 10),
    eye: new THREE.SphereGeometry(0.024, 6, 6),
    upperArm: new THREE.BoxGeometry(0.11, 0.27, 0.11),
    forearm: new THREE.BoxGeometry(0.095, 0.23, 0.095),
    thigh: new THREE.BoxGeometry(0.145, 0.39, 0.155),
    shin: new THREE.BoxGeometry(0.125, 0.35, 0.135),
    shoe: new THREE.BoxGeometry(0.145, 0.095, 0.25),
    shadow: new THREE.CircleGeometry(0.38, 16),
  };
}

function shortestAngleLerp(current: number, target: number, alpha: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * alpha;
}

interface RemoteAvatarProps {
  peer: PresenceEntry;
  geos: ReturnType<typeof createAvatarGeometries>;
}

const RemoteAvatar: React.FC<RemoteAvatarProps> = ({ peer, geos }) => {
  const rootRef = useRef<THREE.Group>(null);
  const facingRef = useRef<THREE.Group>(null);
  const armLRef = useRef<THREE.Group>(null);
  const armRRef = useRef<THREE.Group>(null);
  const legLRef = useRef<THREE.Group>(null);
  const legRRef = useRef<THREE.Group>(null);

  const smoothPos = useRef(new THREE.Vector3(peer.x, peer.y, peer.z));
  const smoothRot = useRef(peer.rotation);
  const walkPhase = useRef(0);
  const shirtMat = useMemo(() => colored(peer.avatarColor || "#475569", 0.78, 0.03), [peer.avatarColor]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const alpha = 1 - Math.exp(-10 * dt);

    // Smoothly interpolate toward the latest RTDB position & rotation
    smoothPos.current.x += (peer.x - smoothPos.current.x) * alpha;
    smoothPos.current.y += (peer.y - smoothPos.current.y) * alpha;
    smoothPos.current.z += (peer.z - smoothPos.current.z) * alpha;
    smoothRot.current = shortestAngleLerp(smoothRot.current, peer.rotation, alpha);

    const isWalking = peer.animState === "walking";
    let swing = 0;
    if (isWalking) {
      walkPhase.current += dt * 9.5;
      swing = Math.sin(walkPhase.current) * 0.58;
    }

    const bob = isWalking ? Math.abs(Math.sin(walkPhase.current)) * 0.035 : 0;

    if (rootRef.current) {
      rootRef.current.position.set(
        smoothPos.current.x,
        smoothPos.current.y + bob,
        smoothPos.current.z
      );
    }
    if (facingRef.current) {
      facingRef.current.rotation.y = smoothRot.current + Math.PI;
    }

    if (legLRef.current) legLRef.current.rotation.x = isWalking ? swing : legLRef.current.rotation.x * (1 - alpha);
    if (legRRef.current) legRRef.current.rotation.x = isWalking ? -swing : legRRef.current.rotation.x * (1 - alpha);
    if (armLRef.current) armLRef.current.rotation.x = isWalking ? -swing * 0.75 : armLRef.current.rotation.x * (1 - alpha);
    if (armRRef.current) armRRef.current.rotation.x = isWalking ? swing * 0.75 : armRRef.current.rotation.x * (1 - alpha);
  });

  return (
    <group ref={rootRef} position={[peer.x, peer.y, peer.z]}>
      {/* Ground contact shadow (muted, without the local student's highlight ring) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} geometry={geos.shadow} material={mat.shadow} />

      <group ref={facingRef} rotation={[0, peer.rotation + Math.PI, 0]}>
        {/* Upper body */}
        <group position={[0, 0.86, 0]}>
          <mesh position={[0, 0.27, 0]} geometry={geos.torso} material={shirtMat} />
          <mesh position={[0, 0.68, 0]} geometry={geos.head} material={mat.skin} />
          <mesh position={[0, 0.79, -0.02]} scale={[1.02, 0.62, 1]} geometry={geos.hair} material={mat.hair} />
          <mesh position={[-0.052, 0.7, 0.125]} geometry={geos.eye} material={mat.eye} />
          <mesh position={[0.052, 0.7, 0.125]} geometry={geos.eye} material={mat.eye} />

          <group ref={armLRef} position={[-0.3, 0.48, 0]}>
            <mesh position={[0, -0.135, 0]} geometry={geos.upperArm} material={shirtMat} />
            <mesh position={[0, -0.37, 0]} geometry={geos.forearm} material={mat.skin} />
          </group>

          <group ref={armRRef} position={[0.3, 0.48, 0]}>
            <mesh position={[0, -0.135, 0]} geometry={geos.upperArm} material={shirtMat} />
            <mesh position={[0, -0.37, 0]} geometry={geos.forearm} material={mat.skin} />
          </group>
        </group>

        {/* Legs */}
        <group ref={legLRef} position={[-0.115, 0.86, 0]}>
          <mesh position={[0, -0.195, 0]} geometry={geos.thigh} material={mat.pants} />
          <mesh position={[0, -0.56, 0]} geometry={geos.shin} material={mat.pants} />
          <mesh position={[0, -0.76, 0.04]} geometry={geos.shoe} material={mat.shoe} />
        </group>

        <group ref={legRRef} position={[0.115, 0.86, 0]}>
          <mesh position={[0, -0.195, 0]} geometry={geos.thigh} material={mat.pants} />
          <mesh position={[0, -0.56, 0]} geometry={geos.shin} material={mat.pants} />
          <mesh position={[0, -0.76, 0.04]} geometry={geos.shoe} material={mat.shoe} />
        </group>
      </group>

      {/* First-name floating tag */}
      <Html
        position={[0, 2.08, 0]}
        center
        distanceFactor={14}
        style={{ pointerEvents: "none", userSelect: "none" }}
      >
        <div className="px-2 py-0.5 rounded-full bg-slate-900/75 text-slate-100 text-[11px] font-semibold border border-white/15 shadow whitespace-nowrap backdrop-blur-xs">
          {peer.displayName}
        </div>
      </Html>
    </group>
  );
};

/**
 * Renders ONLY real active remote students from Firebase Realtime Database (/presence).
 * Zero simulated users, bots, or NPCs.
 */
export function RemotePlayers() {
  const peers = usePresenceStore((s) => s.peers);
  const myUid = useAuthStore((s) => s.user?.uid);
  const { camera } = useThree();
  const [visiblePeers, setVisiblePeers] = useState<PresenceEntry[]>([]);
  const geos = useMemo(() => createAvatarGeometries(), []);

  useEffect(() => {
    return () => {
      for (const geo of Object.values(geos)) {
        geo.dispose();
      }
    };
  }, [geos]);

  // Periodically prune entries older than 20s and keep nearest <= 50 within 60m
  useEffect(() => {
    const refresh = () => {
      setVisiblePeers(
        selectVisibleRemotePeers(
          peers,
          myUid,
          camera.position.x,
          camera.position.z,
          Date.now(),
          PRESENCE_MAX_DISTANCE,
          PRESENCE_MAX_RENDERED
        )
      );
    };

    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [peers, myUid, camera]);

  if (visiblePeers.length === 0) return null;

  return (
    <group name="remote-online-students">
      {visiblePeers.map((peer) => (
        <RemoteAvatar key={peer.uid} peer={peer} geos={geos} />
      ))}
    </group>
  );
}
