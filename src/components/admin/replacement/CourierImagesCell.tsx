"use client"

import { useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { uploadDocumentToCloudinary, type UploadProgress } from '@/lib/cloudinary'
import { useERP } from '@/lib/erp/provider'
import type { ReplacementReturnRecord } from '@/lib/erp/types'
import { formatDate } from '@/lib/erp/utils'

const COURIER_IMAGE_FOLDER = 'power-int/replacement-return-courier'
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif'
const IMAGE_TYPES = /^image\/(jpeg|png|heic|heif)$/
const IMAGE_EXTENSIONS = /\.(jpe?g|png|heic|heif)$/i

/**
 * Courier receipt / parcel booking slip photos of a replacement return. Uploading opens only after
 * final approval; the photos stay on the return as proof the products went out by courier.
 */
export function CourierImagesCell({ item, canEdit }: { item: ReplacementReturnRecord; canEdit: boolean }) {
  const { addReturnCourierImage, removeReturnCourierImage } = useERP()
  const inputRef = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const images = Object.values(item.courierImages ?? {}).sort((left, right) => left.uploadedAt.localeCompare(right.uploadedAt))
  const approved = item.status === 'approved'
  const busy = progress !== null || removingId !== null

  async function handleFiles(files: FileList | null) {
    const list = Array.from(files ?? [])
    if (inputRef.current) inputRef.current.value = ''
    if (list.length === 0) return
    setError('')
    for (const file of list) {
      if (!IMAGE_TYPES.test(file.type) && !IMAGE_EXTENSIONS.test(file.name)) {
        setError('Use a JPG, PNG or HEIC photo.')
        continue
      }
      try {
        const uploaded = await uploadDocumentToCloudinary(file, COURIER_IMAGE_FOLDER, setProgress)
        await addReturnCourierImage(item.id, { url: uploaded.imageUrl, publicId: uploaded.imagePublicId })
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not upload the image.')
        break
      }
    }
    setProgress(null)
  }

  async function handleRemove(imageId: string) {
    if (!window.confirm('Remove this courier image?')) return
    setError('')
    setRemovingId(imageId)
    try {
      await removeReturnCourierImage(item.id, imageId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove the image.')
    } finally {
      setRemovingId(null)
    }
  }

  if (!approved && images.length === 0) {
    return <span className="text-xs text-muted-foreground">After approval</span>
  }

  return (
    <div className="min-w-32 space-y-1.5">
      {images.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {images.map((image) => (
            <div key={image.id} className="group relative">
              <a
                href={image.url}
                target="_blank"
                rel="noreferrer"
                title={`Uploaded by ${image.uploadedByName} on ${formatDate(image.uploadedAt)}`}
                className="block h-12 w-12 overflow-hidden rounded-md border border-border bg-muted"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt="Courier receipt" className="h-full w-full object-cover" loading="lazy" />
              </a>
              {canEdit ? (
                <button
                  type="button"
                  aria-label="Remove courier image"
                  disabled={busy}
                  onClick={() => void handleRemove(image.id)}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow sm:hidden sm:group-hover:flex disabled:opacity-50"
                >
                  {removingId === image.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {approved && canEdit ? (
        <>
          <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} multiple className="hidden" onChange={(event) => void handleFiles(event.target.files)} />
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} onClick={() => inputRef.current?.click()}>
            {progress ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {progress ? (progress.stage === 'compressing' ? 'Preparing…' : `Uploading ${progress.percent}%`) : images.length ? 'Add more' : 'Upload courier image'}
          </Button>
        </>
      ) : images.length === 0 ? (
        <span className="text-xs text-muted-foreground">No image</span>
      ) : null}

      {error ? (
        <p role="alert" className="max-w-48 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : null}
    </div>
  )
}
