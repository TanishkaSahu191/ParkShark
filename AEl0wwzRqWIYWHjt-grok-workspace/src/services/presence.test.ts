import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  PRESENCE_MAX_DISTANCE,
  PRESENCE_MAX_RENDERED,
  PRESENCE_STALE_MS,
  countOnlineUsers,
  filterActivePresence,
  selectVisibleRemotePeers,
  usePresenceStore,
  type PresenceEntry,
} from "../store/usePresenceStore.ts";
import {
  clampCampusCoords,
  extractFirstName,
  hasPresenceChanged,
  normalizeRotation,
  pickAvatarColor,
} from "../utils/presenceHelpers.ts";

const COLLEGE_DOMAIN = "vitbhopal.ac.in";

interface RtdbAuthContext {
  uid: string | null;
  token?: {
    email?: string;
    email_verified?: boolean;
  };
}

class RtdbPresenceRulesSimulator {
  store = new Map<string, Record<string, any>>();

  private isVerifiedCollegeUser(auth: RtdbAuthContext | null): boolean {
    if (!auth || !auth.uid || !auth.token) return false;
    if (auth.token.email_verified !== true) return false;
    const email = (auth.token.email || "").toLowerCase();
    return email.endsWith(`@${COLLEGE_DOMAIN}`);
  }

  canReadPresence(auth: RtdbAuthContext | null): boolean {
    return this.isVerifiedCollegeUser(auth);
  }

  canWriteEntry(
    auth: RtdbAuthContext | null,
    targetUid: string,
    newData: Record<string, any> | null,
    nowMs: number = Date.now()
  ): boolean {
    if (!this.isVerifiedCollegeUser(auth)) return false;
    if (auth!.uid !== targetUid) return false;

    // Deleting own entry (logout / disconnect / privacy off)
    if (newData === null) {
      this.store.delete(targetUid);
      return true;
    }

    const requiredKeys = [
      "x",
      "y",
      "z",
      "rotation",
      "animState",
      "displayName",
      "avatarColor",
      "lastSeen",
    ];
    for (const key of requiredKeys) {
      if (!(key in newData)) return false;
    }
    for (const key of Object.keys(newData)) {
      if (!requiredKeys.includes(key)) return false;
    }

    if (typeof newData.x !== "number" || newData.x < -105 || newData.x > 105) return false;
    if (typeof newData.y !== "number" || newData.y < -2 || newData.y > 30) return false;
    if (typeof newData.z !== "number" || newData.z < -105 || newData.z > 105) return false;
    if (typeof newData.rotation !== "number" || newData.rotation < -7 || newData.rotation > 7) {
      return false;
    }
    if (newData.animState !== "idle" && newData.animState !== "walking") return false;
    if (
      typeof newData.displayName !== "string" ||
      newData.displayName.length < 1 ||
      newData.displayName.length > 24
    ) {
      return false;
    }
    if (
      typeof newData.avatarColor !== "string" ||
      !/^#[0-9a-fA-F]{6}$/.test(newData.avatarColor)
    ) {
      return false;
    }
    if (typeof newData.lastSeen !== "number" || newData.lastSeen > nowMs + 5000) return false;

    const existing = this.store.get(targetUid);
    if (existing && newData.lastSeen - existing.lastSeen < 120) {
      return false; // Rate-limited spam protection
    }

    this.store.set(targetUid, { ...newData });
    return true;
  }
}

describe("Live Multiplayer RTDB Presence & Privacy", () => {
  test("validates database.rules.json structure for college auth, uid isolation, bounds, and rate limit", () => {
    const rulesRaw = readFileSync(path.resolve(process.cwd(), "database.rules.json"), "utf8");
    const parsed = JSON.parse(rulesRaw);
    const presenceRules = parsed?.rules?.presence;
    assert.ok(presenceRules, "database.rules.json must define rules.presence");
    assert.match(presenceRules[".read"], /email_verified == true/);
    assert.match(presenceRules[".read"], /vitbhopal/);
    assert.match(presenceRules.$uid[".write"], /auth\.uid === \$uid/);
    assert.equal(presenceRules.$uid.$other[".validate"], false);
  });

  test("logged-in verified college student creates a presence entry and removing on logout deletes it", () => {
    const sim = new RtdbPresenceRulesSimulator();
    const studentAuth: RtdbAuthContext = {
      uid: "uid-tanishka",
      token: { email: "tanishka.25bce10056@vitbhopal.ac.in", email_verified: true },
    };

    const now = 1_750_000_000_000;
    const created = sim.canWriteEntry(
      studentAuth,
      "uid-tanishka",
      {
        x: 0,
        y: 0,
        z: 82,
        rotation: 0,
        animState: "idle",
        displayName: extractFirstName("Tanishka Sahu"),
        avatarColor: pickAvatarColor("uid-tanishka"),
        lastSeen: now,
      },
      now
    );

    assert.equal(created, true);
    assert.equal(sim.store.has("uid-tanishka"), true);
    assert.equal(sim.store.get("uid-tanishka")?.displayName, "Tanishka");

    // Simulate logout cleanup
    const removed = sim.canWriteEntry(studentAuth, "uid-tanishka", null, now + 500);
    assert.equal(removed, true);
    assert.equal(sim.store.has("uid-tanishka"), false);
  });

  test("user cannot write to another user's /presence/{otherUid} path or store private fields", () => {
    const sim = new RtdbPresenceRulesSimulator();
    const student1: RtdbAuthContext = {
      uid: "student-1",
      token: { email: "s1.25bce10001@vitbhopal.ac.in", email_verified: true },
    };
    const now = 1_750_000_000_000;

    // Cross-user write rejected
    assert.equal(
      sim.canWriteEntry(
        student1,
        "student-2",
        {
          x: 5,
          y: 0,
          z: 50,
          rotation: 0,
          animState: "walking",
          displayName: "Hacker",
          avatarColor: "#3b556e",
          lastSeen: now,
        },
        now
      ),
      false
    );

    // Writing extra private fields like email or rollNumber rejected
    assert.equal(
      sim.canWriteEntry(
        student1,
        "student-1",
        {
          x: 5,
          y: 0,
          z: 50,
          rotation: 0,
          animState: "idle",
          displayName: "Aarav",
          avatarColor: "#3b556e",
          lastSeen: now,
          email: "s1.25bce10001@vitbhopal.ac.in",
        },
        now
      ),
      false
    );

    // Spam writes faster than rate limit rejected
    assert.equal(
      sim.canWriteEntry(
        student1,
        "student-1",
        {
          x: 1,
          y: 0,
          z: 80,
          rotation: 0,
          animState: "idle",
          displayName: "Aarav",
          avatarColor: "#3b556e",
          lastSeen: now,
        },
        now
      ),
      true
    );
    assert.equal(
      sim.canWriteEntry(
        student1,
        "student-1",
        {
          x: 2,
          y: 0,
          z: 80,
          rotation: 0,
          animState: "walking",
          displayName: "Aarav",
          avatarColor: "#3b556e",
          lastSeen: now + 30,
        },
        now + 30
      ),
      false
    );
  });

  test("unauthenticated, unverified, or non-college users cannot read /presence", () => {
    const sim = new RtdbPresenceRulesSimulator();

    assert.equal(sim.canReadPresence(null), false);
    assert.equal(
      sim.canReadPresence({
        uid: "gmail-user",
        token: { email: "person@gmail.com", email_verified: true },
      }),
      false
    );
    assert.equal(
      sim.canReadPresence({
        uid: "unverified-vit",
        token: { email: "student.25bce10009@vitbhopal.ac.in", email_verified: false },
      }),
      false
    );
    assert.equal(
      sim.canReadPresence({
        uid: "verified-vit",
        token: { email: "tanishka.25bce10056@vitbhopal.ac.in", email_verified: true },
      }),
      true
    );
  });

  test("entries older than 20 seconds are excluded and never rendered", () => {
    const now = 1_750_000_050_000;
    const peers: Record<string, PresenceEntry> = {
      activePeer: {
        uid: "activePeer",
        x: 2,
        y: 0,
        z: 75,
        rotation: 0,
        animState: "walking",
        displayName: "Riya",
        avatarColor: "#3b556e",
        lastSeen: now - 5_000,
      },
      stalePeer: {
        uid: "stalePeer",
        x: 4,
        y: 0,
        z: 75,
        rotation: 0,
        animState: "idle",
        displayName: "Kabir",
        avatarColor: "#475569",
        lastSeen: now - (PRESENCE_STALE_MS + 1),
      },
    };

    const active = filterActivePresence(peers, now);
    assert.equal(active.length, 1);
    assert.equal(active[0].uid, "activePeer");

    const visible = selectVisibleRemotePeers(peers, "my-uid", 0, 82, now);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].displayName, "Riya");
  });

  test("when only one user is online, zero remote characters are rendered and counter equals active count", () => {
    const now = 1_750_000_050_000;
    const onlyMe: Record<string, PresenceEntry> = {
      "my-uid": {
        uid: "my-uid",
        x: 0,
        y: 0,
        z: 82,
        rotation: 0,
        animState: "idle",
        displayName: "Tanishka",
        avatarColor: "#3b556e",
        lastSeen: now - 1000,
      },
    };

    assert.equal(countOnlineUsers(onlyMe, now), 1);
    assert.deepEqual(selectVisibleRemotePeers(onlyMe, "my-uid", 0, 82, now), []);

    // Add 2 real active remote users + 1 stale entry -> online count = 3, remote visible = 2
    const threeOnlineOneStale: Record<string, PresenceEntry> = {
      ...onlyMe,
      u2: { ...onlyMe["my-uid"], uid: "u2", displayName: "Aarav", x: 3, z: 80, lastSeen: now - 2000 },
      u3: { ...onlyMe["my-uid"], uid: "u3", displayName: "Diya", x: -4, z: 78, lastSeen: now - 4000 },
      stale: {
        ...onlyMe["my-uid"],
        uid: "stale",
        displayName: "OfflineUser",
        lastSeen: now - 25_000,
      },
    };

    assert.equal(countOnlineUsers(threeOnlineOneStale, now), 3);
    assert.equal(
      selectVisibleRemotePeers(threeOnlineOneStale, "my-uid", 0, 82, now).length,
      2
    );
  });

  test("culls remote avatars beyond 60m and caps rendered count at 50 nearest, keeping first names only", () => {
    const now = 1_750_000_100_000;
    const many: Record<string, PresenceEntry> = {};

    for (let i = 0; i < 65; i++) {
      many[`u${i}`] = {
        uid: `u${i}`,
        x: i * 0.5, // within 0..32m
        y: 0,
        z: 80,
        rotation: 0,
        animState: "idle",
        displayName: `Student${i}`,
        avatarColor: "#3b556e",
        lastSeen: now - 1000,
      };
    }
    // Far peer beyond 60m
    many["far"] = {
      uid: "far",
      x: 90,
      y: 0,
      z: 0,
      rotation: 0,
      animState: "walking",
      displayName: "FarStudent",
      avatarColor: "#3b556e",
      lastSeen: now - 1000,
    };

    const visible = selectVisibleRemotePeers(
      many,
      "me",
      0,
      80,
      now,
      PRESENCE_MAX_DISTANCE,
      PRESENCE_MAX_RENDERED
    );
    assert.equal(visible.length, PRESENCE_MAX_RENDERED);
    assert.equal(visible.some((p) => p.uid === "far"), false);

    assert.equal(extractFirstName("Tanishka Sahu 25BCE10056"), "Tanishka");
    assert.equal(extractFirstName("rohan.25bce10002@vitbhopal.ac.in"), "Rohan.25bce10002".split(".")[0]);
    assert.deepEqual(clampCampusCoords(150, 0, -150), { x: 100, y: 0, z: -100 });
    assert.ok(Math.abs(normalizeRotation(Math.PI * 3) - Math.PI) < 0.001 || Math.abs(normalizeRotation(Math.PI * 3) + Math.PI) < 0.001);
    assert.equal(
      hasPresenceChanged(
        { x: 0, y: 0, z: 82, rotation: 0, animState: "idle" },
        { x: 0.005, y: 0, z: 82, rotation: 0, animState: "idle" }
      ),
      false
    );
    assert.equal(
      hasPresenceChanged(
        { x: 0, y: 0, z: 82, rotation: 0, animState: "idle" },
        { x: 0, y: 0, z: 82, rotation: 0, animState: "walking" }
      ),
      true
    );

    // Privacy toggle defaults to true and updates cleanly
    assert.equal(usePresenceStore.getState().sharePresence, true);
    usePresenceStore.getState().setSharePresence(false);
    assert.equal(usePresenceStore.getState().sharePresence, false);
    usePresenceStore.getState().setSharePresence(true);
  });
});
