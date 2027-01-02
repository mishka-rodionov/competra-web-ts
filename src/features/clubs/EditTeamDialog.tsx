import { useState } from 'react'
import { teamRepository } from '../../api/teamRepository'
import { FormDialog } from '../../components/FormDialog'
import { LabeledSelect } from '../../components/LabeledSelect'
import { useHasChanges } from '../../lib/useHasChanges'
import type { Team } from '../../types/team'
import { SPORT_TYPES } from '../competitions/labels'

interface EditTeamDialogProps {
  team: Team
  onDismiss: () => void
  onSaved: (team: Team) => void
}

export function EditTeamDialog({ team, onDismiss, onSaved }: EditTeamDialogProps) {
  const [name, setName] = useState(team.name)
  const [sportType, setSportType] = useState(team.sportType)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    if (!name.trim()) {
      setError('Укажите название')
      return null
    }
    setSaving(true)
    setError(null)
    const result = await teamRepository.updateTeam(team.id, { name: name.trim(), sportType })
    setSaving(false)
    if (result.kind === 'success') return () => onSaved(result.data)
    setError(result.message)
    return null
  }

  const hasChanges = useHasChanges([name, sportType])

  return (
    <FormDialog
      title="Редактирование команды"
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
      <LabeledSelect label="Вид спорта" value={sportType} options={SPORT_TYPES} onChange={setSportType} />
    </FormDialog>
  )
}
