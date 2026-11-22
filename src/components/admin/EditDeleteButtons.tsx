import { Edit, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'

/** The Edit and Delete icon buttons at the end of a list row. A button is left out when its handler is. */
export function EditDeleteButtons({
  name,
  onEdit,
  onDelete,
  deleteDisabled,
}: {
  name: string
  onEdit?: () => void
  onDelete?: () => void
  deleteDisabled?: boolean
}) {
  return (
    <>
      {onEdit ? (
        <Button variant="outline" size="icon" className="h-9 w-9" onClick={onEdit} aria-label={`Edit ${name}`}>
          <Edit className="h-4 w-4" />
        </Button>
      ) : null}
      {onDelete ? (
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 text-destructive hover:text-destructive"
          onClick={onDelete}
          disabled={deleteDisabled}
          aria-label={`Delete ${name}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ) : null}
    </>
  )
}
