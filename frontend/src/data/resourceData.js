// ============================================================================
// NIELIT Bhubaneswar Smart Centre - Resource Data Registry
// Data is dynamically populated from PostgreSQL database and persisted locally.
// Default records are synchronized directly with the PostgreSQL database schema.
// ============================================================================

export const defaultCourses = [
  { id: 1, course_code: 'PY-101', course_name: 'Python Programming', total_training_hours: 120, required_lab_type: 'Lab', required_equipment: 'Desktop Computer, Projector', maximum_batch_size: 30, description: 'Programming and Python fundamentals' },
  { id: 2, course_code: 'WEB-101', course_name: 'Web Development', total_training_hours: 150, required_lab_type: 'Lab', required_equipment: 'Desktop Computer, Projector', maximum_batch_size: 30, description: 'HTML, CSS, JavaScript and web development' },
  { id: 3, course_code: 'DB-101', course_name: 'Database Management', total_training_hours: 100, required_lab_type: 'Lab', required_equipment: 'Desktop Computer, Projector', maximum_batch_size: 30, description: 'SQL and relational database concepts' },
  { id: 4, course_code: 'AIML-101', course_name: 'Artificial Intelligence & Machine Learning', total_training_hours: 120, required_lab_type: 'Lab', required_equipment: 'Desktop Computer, Projector', maximum_batch_size: 30, description: 'Artificial Intelligence & Machine Learning Fundamentals' },
  { id: 5, course_code: 'IoT-101', course_name: 'Internet of Things', total_training_hours: 120, required_lab_type: 'Lab', required_equipment: 'Desktop Computer, Projector', maximum_batch_size: 30, description: 'Internet of Things Fundamentals' }
];

export const defaultBatches = [
  { id: 1, course_id: 1, room_id: 3, batch_code: 'PY-B01', batch_name: 'Python Batch 01', student_count: 25, start_date: '2026-10-01', end_date: '2026-12-31', status: 'Active' },
  { id: 2, course_id: 2, room_id: 4, batch_code: 'WEB-B01', batch_name: 'Web Development Batch 01', student_count: 28, start_date: '2026-10-05', end_date: '2027-01-15', status: 'Active' },
  { id: 3, course_id: 3, room_id: 1, batch_code: 'DB-B01', batch_name: 'Database Batch 01', student_count: 20, start_date: '2026-10-10', end_date: '2026-12-20', status: 'Active' },
  { id: 4, course_id: 4, room_id: 5, batch_code: 'AIML-B01', batch_name: 'AIML Batch 01', student_count: 30, start_date: '2026-10-15', end_date: '2026-12-25', status: 'Active' },
  { id: 5, course_id: 5, room_id: 2, batch_code: 'IOT-B01', batch_name: 'IOT Batch 01', student_count: 30, start_date: '2026-10-15', end_date: '2026-12-20', status: 'Active' }
];

export const defaultRooms = [
  { id: 1, floor_id: 1, room_number: '101', room_name: 'Classroom 101', room_type: 'Classroom', capacity: 40, status: 'Active' },
  { id: 2, floor_id: 1, room_number: '102', room_name: 'Classroom 102', room_type: 'Classroom', capacity: 40, status: 'Active' },
  { id: 3, floor_id: 1, room_number: 'LAB-1', room_name: 'Computer Lab 1', room_type: 'Lab', capacity: 30, status: 'Active' },
  { id: 4, floor_id: 1, room_number: 'LAB-2', room_name: 'Computer Lab 2', room_type: 'Lab', capacity: 30, status: 'Active' },
  { id: 5, floor_id: 1, room_number: 'LAB-3', room_name: 'AI and Data Lab', room_type: 'Lab', capacity: 30, status: 'Active' },
  { id: 21, floor_id: 1, room_number: 'LAB-04', room_name: 'Computer Lab 4 (Cloud & DevOps)', room_type: 'Lab', capacity: 30, status: 'Active' },
  { id: 22, floor_id: 2, room_number: 'CR-201', room_name: 'Classroom 201 (VLSI Design)', room_type: 'Classroom', capacity: 42, status: 'Active' },
  { id: 23, floor_id: 2, room_number: 'CR-202', room_name: 'Classroom 202 (Network Admin)', room_type: 'Classroom', capacity: 35, status: 'Active' },
  { id: 24, floor_id: 1, room_number: 'AUD-G10', room_name: 'Seminar Hall AUD-G10', room_type: 'Seminar Hall', capacity: 105, status: 'Active' },
  { id: 15, floor_id: 1, room_number: 'SRV-G00', room_name: 'Server & Tech Hub', room_type: 'Infrastructure', capacity: 10, status: 'Active' }
];

export const defaultFaculty = [
  { id: 1, employee_code: 'FAC-001', full_name: 'Anil Kumar Shaw', designation: 'Director Incharge', specialization: 'Web Devlopment & Database Management', email: 'dir-bbsr@nielit.gov.in', phone: '', availability_status: 'Available' },
  { id: 2, employee_code: 'FAC-002', full_name: 'Harihar Dash', designation: 'Scientist-C', specialization: 'IoT, Cyber Security', email: 'harihar.dash@nielit.gov.in', phone: '', availability_status: 'Available' },
  { id: 3, employee_code: 'FAC-003', full_name: 'KHAIRNAR AMOL ANIL', designation: 'Scientist-B', specialization: 'Internet of Things & VLSI Design', email: 'amolkhairnar@nielit.gov.in', phone: '', availability_status: 'Available' },
  { id: 4, employee_code: 'FAC-004', full_name: 'Kaushik Mohanty', designation: 'Lab Instructor & Project Associate', specialization: 'Computer Networking', email: 'kaushiksoumik@gmail.com', phone: '', availability_status: 'On Leave' },
  { id: 5, employee_code: 'FAC-005', full_name: 'Sayantan Mandal', designation: 'Scientist-C', specialization: 'AI/ML', email: 'sayantanmandal@nielit.gov.in', phone: '', availability_status: 'Available' },
  { id: 7, employee_code: 'JF-01', full_name: 'Bijaylaxmi Behera', designation: 'Junior Faculty', specialization: 'Python', email: 'beherabijaylaxmi@gmail.com', phone: '', availability_status: 'Available' },
  { id: 8, employee_code: 'SF-01', full_name: 'Madhusmita Mohanty', designation: 'Senior Faculty', specialization: 'VLSI', email: 'madhusmita.nielit@gmail.com', phone: '', availability_status: 'Available' }
];

export const defaultEquipment = [
  { id: 1, asset_code: 'PC-001', equipment_name: 'Desktop Computer 01', category: 'Computer', brand: 'Acer', model: 'OptiPlex', room_id: 3, purchase_date: null, status: 'Active' },
  { id: 2, asset_code: 'PC-002', equipment_name: 'Desktop Computer 02', category: 'Computer', brand: 'Acer', model: 'OptiPlex', room_id: 3, purchase_date: null, status: 'Active' },
  { id: 3, asset_code: 'PC-003', equipment_name: 'Desktop Computer 03', category: 'Computer', brand: 'Acer', model: 'ProDesk', room_id: 3, purchase_date: null, status: 'Active' },
  { id: 4, asset_code: 'PROJ-001', equipment_name: 'Projector 01', category: 'Smart Board', brand: 'Epson', model: 'EB-X06', room_id: 3, purchase_date: null, status: 'Active' },
  { id: 5, asset_code: 'UPS-001', equipment_name: 'UPS Unit 01', category: 'UPS', brand: 'APC', model: '650VA', room_id: 3, purchase_date: null, status: 'Active' },
  { id: 6, asset_code: 'PC-004', equipment_name: 'Desktop Computer 04', category: 'Computer', brand: 'Acer', model: 'ProDesk', room_id: 4, purchase_date: null, status: 'Active' },
  { id: 7, asset_code: 'PROJ-002', equipment_name: 'Projector 02', category: 'Smart Board', brand: 'Epson', model: 'EB-X06', room_id: 4, purchase_date: null, status: 'Active' }
];

export const STORAGE_KEYS = {
    COURSES: 'nielit_db_courses',
    BATCHES: 'nielit_db_batches',
    ROOMS: 'nielit_db_rooms',
    FACULTY: 'nielit_db_faculty',
    EQUIPMENT: 'nielit_db_equipment'
};

export function getStoredResourceData(key, fallback = []) {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    return parsed;
                }
            }
        }
    } catch {
        // Fallback gracefully
    }
    return fallback;
}

export function saveStoredResourceData(key, data) {
    try {
        if (typeof window !== 'undefined' && window.localStorage && Array.isArray(data)) {
            localStorage.setItem(key, JSON.stringify(data));
        }
    } catch {
        // Fallback gracefully
    }
}

// Initial state getters (loads from local persistence if updated, otherwise empty default)
export const getInitialCourses = () => getStoredResourceData(STORAGE_KEYS.COURSES, defaultCourses);
export const getInitialBatches = () => getStoredResourceData(STORAGE_KEYS.BATCHES, defaultBatches);
export const getInitialRooms = () => getStoredResourceData(STORAGE_KEYS.ROOMS, defaultRooms);
export const getInitialFaculty = () => getStoredResourceData(STORAGE_KEYS.FACULTY, defaultFaculty);
export const getInitialEquipment = () => getStoredResourceData(STORAGE_KEYS.EQUIPMENT, defaultEquipment);

// Reactive persistence updaters triggered on any database update (Insert, Edit, Delete, or API fetch)
export const updateSavedCourses = (data) => saveStoredResourceData(STORAGE_KEYS.COURSES, data);
export const updateSavedBatches = (data) => saveStoredResourceData(STORAGE_KEYS.BATCHES, data);
export const updateSavedRooms = (data) => saveStoredResourceData(STORAGE_KEYS.ROOMS, data);
export const updateSavedFaculty = (data) => saveStoredResourceData(STORAGE_KEYS.FACULTY, data);
export const updateSavedEquipment = (data) => saveStoredResourceData(STORAGE_KEYS.EQUIPMENT, data);
