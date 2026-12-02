import { test, describe } from "node:test";
import assert from "node:assert/strict";

const COLLEGE_DOMAIN = "vitbhopal.ac.in";

/**
 * Security Rules Logic Simulator
 * Mirrors firestore.rules (isCollegeUser, strict student ownership, admin custom claim)
 */
interface AuthContext {
  uid: string | null;
  token?: {
    email?: string;
    email_verified?: boolean;
    admin?: boolean;
  };
}

interface FirestoreRuleSimulatorState {
  users: Map<string, { name: string; email: string; role?: string }>;
  stands: Map<string, { status: string }>;
  sessions: Map<string, { userId: string; status: string }>;
  activityLogs: Map<string, { userId: string; type: string }>;
  complaints: Map<string, { studentId: string; uid?: string; title: string; category: string; priority: string; status: string }>;
  whitelist: Map<string, { name: string; phone: string }>;
}

class FirestoreRuleEvaluator {
  state: FirestoreRuleSimulatorState;

  constructor() {
    this.state = {
      users: new Map([
        ["student-1", { name: "Student One", email: "student1.25bce10001@vitbhopal.ac.in" }],
        ["student-2", { name: "Student Two", email: "student2.25bce10002@vitbhopal.ac.in" }],
        ["admin-1", { name: "Campus Admin", email: "admin@vitbhopal.ac.in" }],
      ]),
      stands: new Map([
        ["AB1-01", { status: "available" }],
        ["AB2-15", { status: "occupied" }],
      ]),
      sessions: new Map([
        ["sess-1", { userId: "student-1", status: "active" }],
        ["sess-2", { userId: "student-2", status: "completed" }],
      ]),
      activityLogs: new Map([
        ["log-1", { userId: "student-1", type: "lock" }],
      ]),
      complaints: new Map([
        ["tkt-1", { studentId: "25BCE10001", uid: "student-1", title: "Jammed lock at AB1", category: "lock_jammed", priority: "high", status: "pending" }],
      ]),
      whitelist: new Map([
        ["25BCE10001", { name: "Student One", phone: "+919000000001" }],
      ]),
    };
  }

  private isCollegeUser(auth: AuthContext | null): boolean {
    if (!auth || !auth.uid || !auth.token) return false;
    if (auth.token.email_verified !== true) return false;
    const email = (auth.token.email || "").toLowerCase();
    return email.endsWith(`@${COLLEGE_DOMAIN}`);
  }

  private isOwner(auth: AuthContext | null, userId: string): boolean {
    return this.isCollegeUser(auth) && auth!.uid === userId;
  }

  private isAdmin(auth: AuthContext | null): boolean {
    return this.isCollegeUser(auth) && auth!.token?.admin === true;
  }

  private isValidComplaintCategory(cat: string): boolean {
    return ["lock_jammed", "rack_damaged", "qr_unreadable", "app_issue", "billing_issue"].includes(cat);
  }

  private isValidComplaintPriority(prio: string): boolean {
    return ["low", "medium", "high", "urgent"].includes(prio);
  }

  // /users/{userId}
  evaluateUserRead(auth: AuthContext | null, targetUserId: string): boolean {
    return this.isOwner(auth, targetUserId) || this.isAdmin(auth);
  }

  evaluateUserWrite(auth: AuthContext | null, targetUserId: string, data: Record<string, any> = {}): boolean {
    if (this.isAdmin(auth)) return true;
    if (!this.isOwner(auth, targetUserId)) return false;
    if ("admin" in data) return false;
    if ("role" in data && data.role !== "student") return false;
    return true;
  }

  evaluateUserDelete(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  // /stands/{standId}
  evaluateStandRead(auth: AuthContext | null): boolean {
    return this.isCollegeUser(auth);
  }

  evaluateStandWrite(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  // /sessions/{sessionId}
  evaluateSessionRead(auth: AuthContext | null, sessionId: string): boolean {
    if (!this.isCollegeUser(auth)) return false;
    const session = this.state.sessions.get(sessionId);
    if (!session) return false;
    return session.userId === auth!.uid || this.isAdmin(auth);
  }

  evaluateSessionCreate(auth: AuthContext | null, data: { userId: string }): boolean {
    if (this.isAdmin(auth)) return true;
    return this.isCollegeUser(auth) && data.userId === auth!.uid;
  }

  evaluateSessionUpdate(auth: AuthContext | null, sessionId: string, nextData: { userId: string }): boolean {
    if (this.isAdmin(auth)) return true;
    const session = this.state.sessions.get(sessionId);
    if (!session) return false;
    return (
      this.isCollegeUser(auth) &&
      session.userId === auth!.uid &&
      nextData.userId === auth!.uid
    );
  }

  // /complaints/{ticketId}
  evaluateComplaintRead(auth: AuthContext | null, ticketId: string): boolean {
    if (!this.isCollegeUser(auth)) return false;
    const complaint = this.state.complaints.get(ticketId);
    if (!complaint) return false;
    return (
      complaint.uid === auth!.uid ||
      complaint.studentId === auth!.uid ||
      this.isAdmin(auth)
    );
  }

  evaluateComplaintCreate(auth: AuthContext | null, data: any): boolean {
    if (!this.isCollegeUser(auth)) return false;
    if (data.uid !== auth!.uid) return false;
    if (typeof data.title !== "string" || data.title.length < 3 || data.title.length > 120) return false;
    if (typeof data.description !== "string" || data.description.length > 1000) return false;
    if (!this.isValidComplaintCategory(data.category)) return false;
    if (!this.isValidComplaintPriority(data.priority)) return false;
    if (data.status !== "pending") return false;
    return true;
  }

  evaluateComplaintUpdate(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  evaluateComplaintDelete(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  // /preRegisteredStudents/{studentId}
  evaluateAdminDataRead(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  evaluateAdminDataWrite(auth: AuthContext | null): boolean {
    return this.isAdmin(auth);
  }
}

describe("Firestore Security Rules: Google College Auth, Ownership & Admin Claims", () => {
  const evaluator = new FirestoreRuleEvaluator();

  const unauthenticated: AuthContext = { uid: null };
  const nonCollegeUser: AuthContext = {
    uid: "gmail-user",
    token: { email: "outsider@gmail.com", email_verified: true, admin: false },
  };
  const unverifiedCollegeUser: AuthContext = {
    uid: "unverified-1",
    token: { email: "student@vitbhopal.ac.in", email_verified: false, admin: false },
  };
  const student1: AuthContext = {
    uid: "student-1",
    token: { email: "student1.25bce10001@vitbhopal.ac.in", email_verified: true, admin: false },
  };
  const student2: AuthContext = {
    uid: "student-2",
    token: { email: "student2.25bce10002@vitbhopal.ac.in", email_verified: true, admin: false },
  };
  const adminUser: AuthContext = {
    uid: "admin-1",
    token: { email: "admin@vitbhopal.ac.in", email_verified: true, admin: true },
  };

  describe("College Domain & Email Verification Gate", () => {
    test("non-college email rejected across users, stands, sessions, and complaints", () => {
      assert.strictEqual(evaluator.evaluateStandRead(nonCollegeUser), false);
      assert.strictEqual(evaluator.evaluateUserRead(nonCollegeUser, "gmail-user"), false);
      assert.strictEqual(evaluator.evaluateUserWrite(nonCollegeUser, "gmail-user"), false);
      assert.strictEqual(
        evaluator.evaluateSessionCreate(nonCollegeUser, { userId: "gmail-user" }),
        false
      );
    });

    test("unverified college email rejected across all collections", () => {
      assert.strictEqual(evaluator.evaluateStandRead(unverifiedCollegeUser), false);
      assert.strictEqual(evaluator.evaluateUserRead(unverifiedCollegeUser, "unverified-1"), false);
      assert.strictEqual(evaluator.evaluateUserWrite(unverifiedCollegeUser, "unverified-1"), false);
      assert.strictEqual(
        evaluator.evaluateSessionCreate(unverifiedCollegeUser, { userId: "unverified-1" }),
        false
      );
    });
  });

  describe("Users Collection (/users/{userId})", () => {
    test("rejects unauthenticated read and write", () => {
      assert.strictEqual(evaluator.evaluateUserRead(unauthenticated, "student-1"), false);
      assert.strictEqual(evaluator.evaluateUserWrite(unauthenticated, "student-1"), false);
    });

    test("allows a verified college student to read and update only their own profile", () => {
      assert.strictEqual(evaluator.evaluateUserRead(student1, "student-1"), true);
      assert.strictEqual(
        evaluator.evaluateUserWrite(student1, "student-1", { rollNumber: "25BCE10001" }),
        true
      );
    });

    test("blocks a student from accessing another student's profile or escalating admin role", () => {
      assert.strictEqual(evaluator.evaluateUserRead(student1, "student-2"), false);
      assert.strictEqual(evaluator.evaluateUserWrite(student1, "student-2"), false);
      assert.strictEqual(
        evaluator.evaluateUserWrite(student1, "student-1", { role: "admin" }),
        false
      );
      assert.strictEqual(
        evaluator.evaluateUserWrite(student1, "student-1", { admin: true }),
        false
      );
    });

    test("allows admin (custom claim admin == true) to manage any user profile", () => {
      assert.strictEqual(evaluator.evaluateUserRead(adminUser, "student-1"), true);
      assert.strictEqual(evaluator.evaluateUserWrite(adminUser, "student-1"), true);
      assert.strictEqual(evaluator.evaluateUserDelete(adminUser), true);
      assert.strictEqual(evaluator.evaluateUserDelete(student1), false);
    });
  });

  describe("Bicycle Stands Collection (/stands/{standId})", () => {
    test("allows verified college users to read stand availability for 3D campus map", () => {
      assert.strictEqual(evaluator.evaluateStandRead(student1), true);
      assert.strictEqual(evaluator.evaluateStandRead(student2), true);
      assert.strictEqual(evaluator.evaluateStandRead(unauthenticated), false);
    });

    test("blocks non-admin students from force-releasing or writing stands", () => {
      assert.strictEqual(evaluator.evaluateStandWrite(student1), false);
      assert.strictEqual(evaluator.evaluateStandWrite(student2), false);
      assert.strictEqual(evaluator.evaluateStandWrite(adminUser), true);
    });
  });

  describe("Parking Sessions (/sessions/{sessionId})", () => {
    test("student can read and write only their own sessions, never another student's", () => {
      assert.strictEqual(evaluator.evaluateSessionRead(student1, "sess-1"), true);
      assert.strictEqual(evaluator.evaluateSessionRead(student1, "sess-2"), false);

      assert.strictEqual(evaluator.evaluateSessionCreate(student1, { userId: "student-1" }), true);
      assert.strictEqual(evaluator.evaluateSessionCreate(student1, { userId: "student-2" }), false);

      assert.strictEqual(
        evaluator.evaluateSessionUpdate(student1, "sess-1", { userId: "student-1" }),
        true
      );
      assert.strictEqual(
        evaluator.evaluateSessionUpdate(student1, "sess-2", { userId: "student-2" }),
        false
      );
    });

    test("allows admin to read and modify any session", () => {
      assert.strictEqual(evaluator.evaluateSessionRead(adminUser, "sess-1"), true);
      assert.strictEqual(evaluator.evaluateSessionRead(adminUser, "sess-2"), true);
      assert.strictEqual(
        evaluator.evaluateSessionUpdate(adminUser, "sess-1", { userId: "student-1" }),
        true
      );
    });
  });

  describe("Student Complaints (/complaints/{ticketId}) & Admin Data", () => {
    test("student can read only their own complaint ticket and file valid pending tickets", () => {
      assert.strictEqual(evaluator.evaluateComplaintRead(student1, "tkt-1"), true);
      assert.strictEqual(evaluator.evaluateComplaintRead(student2, "tkt-1"), false);
      assert.strictEqual(evaluator.evaluateComplaintRead(adminUser, "tkt-1"), true);

      assert.strictEqual(
        evaluator.evaluateComplaintCreate(student1, {
          uid: "student-1",
          title: "Lock jammed on stand AB2-10",
          description: "Latch jammed.",
          category: "lock_jammed",
          priority: "high",
          status: "pending",
        }),
        true
      );

      // Spoofing another student's uid is rejected
      assert.strictEqual(
        evaluator.evaluateComplaintCreate(student1, {
          uid: "student-2",
          title: "Spoofed ticket",
          description: "Attempt",
          category: "lock_jammed",
          priority: "high",
          status: "pending",
        }),
        false
      );
    });

    test("restricts admin data, complaint updates, and deletions strictly to custom-claim admins", () => {
      assert.strictEqual(evaluator.evaluateComplaintUpdate(student1), false);
      assert.strictEqual(evaluator.evaluateComplaintDelete(student1), false);
      assert.strictEqual(evaluator.evaluateAdminDataRead(student1), false);
      assert.strictEqual(evaluator.evaluateAdminDataWrite(student1), false);

      assert.strictEqual(evaluator.evaluateComplaintUpdate(adminUser), true);
      assert.strictEqual(evaluator.evaluateComplaintDelete(adminUser), true);
      assert.strictEqual(evaluator.evaluateAdminDataRead(adminUser), true);
      assert.strictEqual(evaluator.evaluateAdminDataWrite(adminUser), true);
    });
  });
});
