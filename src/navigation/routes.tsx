import type { ComponentType } from 'react'
import Home from '../screens/Home'
import More from '../screens/More'
import Account from '../screens/Account'
import Calendar from '../screens/Calendar'
import Plans from '../screens/Plans'
import Patients from '../screens/Patients'
import Followups from '../screens/Followups'
export const routes: Record<string, ComponentType> = { home: Home, more: More }
function register(component: ComponentType, names: string) {
  for (const name of names.split(' ')) routes[name] = component
}
register(Account, 'splash welcome phone otp profile setup specialties hours practice settings')
register(Calendar, 'calendar appointment appointmentForm clinics clinic invite blockForm')
register(Plans, 'plans plan planForm library exercise exerciseForm')
register(Patients, 'patients patient patientForm progress reports noteForm')
register(Followups, 'followups feedback reminder notifications')
