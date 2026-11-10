// Test database for the three test files. Every run builds a brand-new throwaway database, so the tests do not
// depend on whatever is in data/gmedic.sqlite (the working database is never opened or written).
//
//   const dbFile = require('./helpers/testDb').create('gmedic-test-');   // BEFORE requiring ../db
//   ...
//   await migrate();            // builds the schema from database/migrations
//   await seedFixture(db);      // adds the small fake demo data the tests expect
//
// Everything below is made up for the tests: no real hospital, patient, phone number or password.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Picks a fresh file in the system temp folder and points the app at it. Call this before anything requires ../db.
function create(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dbFile = path.join(dir, 'test.sqlite');
  process.env.DB_FILE = dbFile;
  return dbFile;
}

// The data the tests assume: hospital HSP2 (open, token booking), a second hospital HSP1, doctor DOC101 at HSP2 with
// three weekly hour blocks, a super admin (USR900), a receptionist who may book emergencies (USR901) and the doctor's
// own login (USR902). The password hash is a placeholder, so nobody can sign in with these accounts.
async function seedFixture(db) {
  const hospital = (id, name, status) => db.query(
    `INSERT INTO hospitals (id, name, address_line1, city, state, pincode, phone, email, status, kyc_status, booking_model, booking_fee, timezone)
     VALUES (?, ?, '1 Test Road', 'Coimbatore', 'Tamil Nadu', '641001', '9000000001', ?, ?, 'VERIFIED', 'TOKEN', 5, 'Asia/Kolkata')`,
    [id, name, `${id.toLowerCase()}@hospital.test`, status]
  );
  await hospital('HSP1', 'Test Hospital One', 'ACTIVE');
  await hospital('HSP2', 'Test Hospital Two', 'ACTIVE');
  for (const id of ['HSP1', 'HSP2']) {
    await db.query('INSERT OR IGNORE INTO hospital_policies (hospital_id, cancellation_window_hours, refund_percent, booking_window_days) VALUES (?, 2, 100, 14)', [id]);
  }

  // The platform-wide feature flags, both off, as the demo data has them (a test that needs one turns it on).
  for (const flag of ['live_queue', 'rotating_qr']) {
    await db.query('INSERT INTO feature_flags (flag_key, hospital_id, enabled) VALUES (?, NULL, 0)', [flag]);
  }

  const user = (id, role, name, username, extra = {}) => db.query(
    `INSERT INTO users (id, role, hospital_id, doctor_id, name, username, email, phone, password_hash, status, can_book_emergency)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'x', 'ACTIVE', ?)`,
    [id, role, extra.hospitalId || null, extra.doctorId || null, name, username, `${username}@test.local`, extra.phone || null, extra.canBookEmergency || 0]
  );
  await user('USR900', 'SUPER_ADMIN', 'Test Admin', 'test.admin');
  await user('USR2001', 'PATIENT', 'Test Patient', 'p9000000002', { phone: '9000000002' }); // a patient-app account
  await user('USR901', 'RECEPTIONIST', 'Desk One', 'desk.one', { hospitalId: 'HSP2', phone: '9000000011', canBookEmergency: 1 });

  await db.query(
    `INSERT INTO doctors (id, hospital_id, name, specialization, fee, availability, verification_status, status)
     VALUES ('DOC101', 'HSP2', 'Dr. Test Demo', 'General Medicine', 500, 'present', 'VERIFIED', 'ACTIVE')`
  );
  await user('USR902', 'DOCTOR', 'Dr. Test Demo', 'test.doctor', { hospitalId: 'HSP2', doctorId: 'DOC101', phone: '9000000012' });

  // Tuesday 15:00-17:00 (3 emergency seats), Monday 20:00-23:00 and Wednesday 07:00-10:00.
  const block = (dow, start, end, capacity, emergencySeats) => db.query(
    `INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_minutes, capacity_per_slot, effective_from, emergency_seats)
     VALUES ('DOC101', ?, ?, ?, 15, ?, '2026-01-01', ?)`,
    [dow, start, end, capacity, emergencySeats]
  );
  await block(2, '15:00', '17:00', 4, 3);
  await block(1, '20:00', '23:00', 4, 0);
  await block(3, '07:00', '10:00', 5, 0);
}

module.exports = { create, seedFixture };
