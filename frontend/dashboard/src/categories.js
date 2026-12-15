// Readable names for the category codes. The code (FAC_WIFI) stays in the database;
// people see the name. Unknown codes fall back to the code itself, so nothing breaks.
export const CATEGORY_INFO = {
  FAC_WIFI: { name: "Wi-Fi and network", about: "Slow or broken internet, no signal in a room" },
  FAC_WATER: { name: "Water and plumbing", about: "No water, leaking taps, blocked drains" },
  FAC_BUILDING: { name: "Classrooms and building", about: "Broken benches, lights, fans, corridors" },
  FAC_LAB: { name: "Lab equipment", about: "Lab computers, projectors or AC that do not work" },
  HOSTEL: { name: "Hostel", about: "Rooms, bathrooms, hostel rules, the warden" },
  SEC_GUARD: { name: "Guards and security", about: "Behaviour of a guard or watchman at the gate" },
  SSEC_STAFF: { name: "Student Section staff", about: "Clerks who delay work or do not cooperate" },
  SSEC_ID: { name: "ID cards", about: "Requests and problems with your ID card" },
  FAC_TEACHER: { name: "Teachers and faculty", about: "Behaviour of a class teacher or faculty member" },
  HOD_COMPLAINT: { name: "Head of department", about: "A complaint about an HOD (never goes to the HOD)" },
  STAFF_SUPERIOR: { name: "Staff about a superior", about: "Staff or faculty complaining about their own superior" },
  PLC: { name: "Placement", about: "Placement doubts and problems" },
  OTHER: { name: "Other", about: "Not clear yet, a person will sort it" },
};

export function categoryName(code) {
  return (CATEGORY_INFO[code] && CATEGORY_INFO[code].name) || code;
}

export function deadlineText(hours) {
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}
