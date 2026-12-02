export interface PreRegisteredStudent {
  collegeId: string;
  name: string;
  phone: string;
  role: "student" | "admin";
}

/**
 * In-memory directory populated solely via admin CSV bulk imports (no hardcoded demo credentials).
 */
export const PRE_REGISTERED_STUDENTS: Record<string, PreRegisteredStudent> = {};

// Auto-hydrate saved bulk students on startup
if (typeof window !== "undefined") {
  try {
    const raw = localStorage.getItem("parkshark_bulk_students");
    if (raw) {
      const list: PreRegisteredStudent[] = JSON.parse(raw);
      for (const s of list) {
        PRE_REGISTERED_STUDENTS[s.collegeId.toUpperCase()] = s;
        PRE_REGISTERED_STUDENTS[s.phone] = s;
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Format any entered 10-digit phone or +91 phone into E.164 (+91XXXXXXXXXX)
 */
export function formatPhoneNumber(input: string): string {
  const cleaned = input.trim().replace(/[\s-]/g, "");
  if (cleaned.startsWith("+")) return cleaned;
  if (cleaned.length === 10) return `+91${cleaned}`;
  if (cleaned.startsWith("91") && cleaned.length === 12) return `+${cleaned}`;
  return cleaned;
}

/**
 * Bulk Student Registration via CSV
 */
export function parseStudentCsv(csvText: string): {
  valid: PreRegisteredStudent[];
  errors: { row: number; reason: string; raw: string }[];
} {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const valid: PreRegisteredStudent[] = [];
  const errors: { row: number; reason: string; raw: string }[] = [];

  if (lines.length === 0) {
    return { valid, errors };
  }

  let startIndex = 0;
  const firstLine = lines[0].toLowerCase();
  if (
    firstLine.includes("name") ||
    firstLine.includes("college") ||
    firstLine.includes("phone") ||
    firstLine.includes("id")
  ) {
    startIndex = 1;
  }

  for (let i = startIndex; i < lines.length; i++) {
    const raw = lines[i];
    const parts = raw.split(",").map((p) => p.trim());
    if (parts.length < 3) {
      errors.push({
        row: i + 1,
        reason: "Must have at least 3 columns (name, collegeId, phone)",
        raw,
      });
      continue;
    }

    const [name, collegeId, phone, roleRaw] = parts;
    if (!name || name.length < 2) {
      errors.push({ row: i + 1, reason: "Invalid name (too short)", raw });
      continue;
    }

    if (!collegeId || collegeId.length < 3) {
      errors.push({ row: i + 1, reason: "Invalid College ID", raw });
      continue;
    }

    const formattedPhone = formatPhoneNumber(phone);
    if (!/^\+\d{10,15}$/.test(formattedPhone)) {
      errors.push({ row: i + 1, reason: `Invalid phone number format: ${phone}`, raw });
      continue;
    }

    const role = roleRaw && roleRaw.toLowerCase() === "admin" ? "admin" : "student";

    valid.push({
      name,
      collegeId: collegeId.toUpperCase(),
      phone: formattedPhone,
      role,
    });
  }

  return { valid, errors };
}

export function bulkRegisterStudents(students: PreRegisteredStudent[]): {
  count: number;
  students: PreRegisteredStudent[];
} {
  const existingBulk: PreRegisteredStudent[] = [];
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("parkshark_bulk_students");
      if (raw) existingBulk.push(...JSON.parse(raw));
    } catch {
      // ignore
    }
  }

  for (const s of students) {
    const upperId = s.collegeId.toUpperCase();
    const formatted = formatPhoneNumber(s.phone);
    const entry: PreRegisteredStudent = { ...s, collegeId: upperId, phone: formatted };

    PRE_REGISTERED_STUDENTS[upperId] = entry;
    PRE_REGISTERED_STUDENTS[formatted] = entry;

    const idx = existingBulk.findIndex((b) => b.collegeId === upperId || b.phone === formatted);
    if (idx >= 0) {
      existingBulk[idx] = entry;
    } else {
      existingBulk.push(entry);
    }
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("parkshark_bulk_students", JSON.stringify(existingBulk));
    } catch {
      // ignore
    }
  }

  return {
    count: students.length,
    students,
  };
}

export function getRegisteredStudents(): PreRegisteredStudent[] {
  const map = new Map<string, PreRegisteredStudent>();

  for (const item of Object.values(PRE_REGISTERED_STUDENTS)) {
    map.set(item.collegeId, item);
  }

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("parkshark_bulk_students");
      if (raw) {
        const list: PreRegisteredStudent[] = JSON.parse(raw);
        for (const s of list) {
          map.set(s.collegeId, s);
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(map.values());
}
