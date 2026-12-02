'use server'

import { localeSchema } from '@avela/contracts'
import { completeExerciseForIdentity } from '@avela/db'
import { auth } from '@clerk/nextjs/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const submissionSchema = z.object({
  exerciseId: z.uuid(),
  locale: localeSchema,
})

export async function completeExercise(formData: FormData) {
  const { userId } = await auth()
  if (!userId) return

  const submission = submissionSchema.safeParse({
    exerciseId: formData.get('exerciseId'),
    locale: formData.get('locale'),
  })
  if (!submission.success) return

  await completeExerciseForIdentity(submission.data.exerciseId, userId)
  revalidatePath(`/${submission.data.locale}/dashboard`)
}
