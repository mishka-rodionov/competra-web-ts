import { useState } from 'react'
import { FormDialog } from '../../components/FormDialog'
import { LabeledSelect } from '../../components/LabeledSelect'
import { useHasChanges } from '../../lib/useHasChanges'
import { SPORT_TYPES } from '../competitions/labels'

interface CreateTeamDialogProps {
  onDismiss: () => void
  /** Создаёт команду; текст ошибки — не удалось, диалог остаётся открытым. */
  onCreate: (name: string, sportType: string) => Promise<string | null>
  onCreated: () => void
}

export function CreateTeamDialog({ onDismiss, onCreate, onCreated }: CreateTeamDialogProps) {
  const [name, setName] = useState('')
  const [sportType, setSportType] = useState(SPORT_TYPES[0][0])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    if (!name.trim()) {
      setError('Укажите название')
      return null
    }
    setSaving(true)
    setError(null)
    const problem = await onCreate(name.trim(), sportType)
    setSaving(false)
    setError(problem)
    return problem ? null : onCreated
  }

  const hasChanges = useHasChanges([name, sportType])

  return (
    <FormDialog
      title="Новая команда"
      hasChanges={hasChanges}
      onSave={handleSave}
      onClose={onDismiss}
      saving={saving}
      error={error}
      saveLabel="Создать"
      savingLabel="Создание…"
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
