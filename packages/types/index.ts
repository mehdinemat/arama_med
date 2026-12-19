export type Block = { id: string; date: string; time: string; duration: number; reason: string }
export type Note = {
  id: string
  patientId: string
  body: string
  date: string
  shared: boolean
  appointmentId?: string
  goal?: string
  stage?: string
}
export type PatientFile = {
  id: string
  patientId: string
  name: string
  data: string
  date: string
  mime: string
  size: number
}
export type Report = {
  id: string
  patientId: string
  planId: string
  exerciseId: string
  date: string
  outcome: number
}

export type Patient = {
  id: string
  name: string
  age: number
  unit: 'ماه' | 'سال'
  clinicId: string
  category: string
  phone: string
  archived?: boolean
  dob?: string
  gender?: string
  caregiver?: string
  assessment?: string
  goals?: string
  privateNote?: string
  avatar?: number
  caregiverPhone?: string
}
export type Appointment = {
  id: string
  patientId: string
  clinicId: string
  date: string
  time: string
  duration: number
  status: string
  location: string
  series?: string
  reminder?: number
  request?: string
  visit?: 'حضوری' | 'آنلاین' | 'منزل مراجع'
}
export type Clinic = {
  id: string
  name: string
  color: string
  shifts: number[]
  start: string
  end: string
  travel: number
  canEdit: boolean
  hours?: Record<number, [string, string]>
  canRequest?: boolean
}
export type Plan = {
  id: string
  patientId: string
  title: string
  goal: string
  start: string
  end: string
  status: 'active' | 'draft' | 'template' | 'ended'
  items: PlanItem[]
  sourceId?: string
}
export type Exercise = {
  id: string
  title: string
  category: string
  duration: number
  level: string
  instructions: string
  minMonths: number
  maxMonths: number
  favorite?: boolean
  recent?: number
  personal?: boolean
  media?: string
}
export type PlanItem = {
  exerciseId: string
  days: number[]
  duration: number
  reps: number
  level: string
  instructions: string
  media?: string
}
export type Feedback = {
  id: string
  patientId: string
  title: string
  body: string
  date: string
  read: boolean
  kind: 'message' | 'missed' | 'renew' | 'feedback' | 'reminder'
  sender: string
  media?: string
  reply?: string
  time?: string
}
export type Profile = {
  name: string
  phone: string
  specialties: string[]
  minAge: number
  maxAge: number
  days: number[]
  start: string
  end: string
  code?: string
  ageUnit?: 'سال' | 'ماه'
  categories?: string[]
}
export type Settings = {
  hidden: boolean
  offline: boolean
  view: 'day' | 'week' | 'month'
  biometric: boolean
  notifications: boolean
  messages: boolean
  reminders: boolean
  subscription: boolean
}
export type DB = {
  patients: Patient[]
  appointments: Appointment[]
  clinics: Clinic[]
  blocks: Block[]
  plans: Plan[]
  exercises: Exercise[]
  notes: Note[]
  reports: Report[]
  files: PatientFile[]
  feedback: Feedback[]
  workspace: string
  profile: Profile
  settings: Settings
  inviteStatus: 'pending' | 'accepted' | 'declined'
  bookingRequests: Appointment[]
  loggedOut?: boolean
}
export type Params = {
  id?: string
  patientId?: string
  tab?: string
  date?: string
  time?: string
  clinicId?: string
  planId?: string
  exerciseId?: string
  mode?: string
}
export type Route = Params & { name: string }
