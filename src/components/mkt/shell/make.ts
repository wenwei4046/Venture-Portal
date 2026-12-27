import { NEW_TASK } from '@/lib/marketing/new-task-links'
import { openNewCampaign } from '../campaign/open-new'
import type { DropItem } from '../frame/Drop'
import { openNewMinutes } from '../minutes/open-new'

/** What + makes, for whoever may open New Task (lib/marketing/may.ts), in whichever view the page stands: a link to it opens it in place
 * (newtask/NewTaskHost.tsx). */
export const MAKE: readonly DropItem[] = [
  { name: 'New Task', icon: 'task', href: NEW_TASK },
  { name: 'New Minutes', icon: 'note', do: () => openNewMinutes() },
  { name: 'New Campaign', icon: 'ads', do: () => openNewCampaign() },
]
export const NOTHING: readonly DropItem[] = []
