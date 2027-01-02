import { useState } from 'react'
import { clubRepository } from '../../api/clubRepository'
import { FormDialog } from '../../components/FormDialog'
import type { Club } from '../../types/club'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { useHasChanges } from '../../lib/useHasChanges'

interface EditClubDialogProps {
  club: Club
  onDismiss: () => void
  onSaved: (club: Club) => void
}

export function EditClubDialog({ club, onDismiss, onSaved }: EditClubDialogProps) {
  const [name, setName] = useState(club.name)
  const [description, setDescription] = useState(club.description ?? '')
  const [allowJoinRequests, setAllowJoinRequests] = useState(club.allowJoinRequests)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    if (!name.trim()) {
      setError('Укажите название')
      return null
    }
    setSaving(true)
    setError(null)
    const result = await clubRepository.updateClub(club.id, {
      name: name.trim(),
      description: description.trim() || null,
      allowJoinRequests,
    })
    setSaving(false)
    if (result.kind === 'success') {
      analytics.trackEvent(AnalyticsEvents.clubUpdated(club.id))
      return () => onSaved(result.data)
    }
    setError(result.message)
    return null
  }

  const hasChanges = useHasChanges([name, description, allowJoinRequests])

  return (
    <FormDialog
      title="Редактирование клуба"
      hasChanges={hasChanges}
      onSave={handleSave}
      onClose={onDismiss}
      saving={saving}
      error={error}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Название"
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Описание"
        rows={3}
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={allowJoinRequests} onChange={(e) => setAllowJoinRequests(e.target.checked)} />
        <span className="text-sm text-fg">Разрешить заявки на вступление</span>
      </label>
    </FormDialog>
  )
}
