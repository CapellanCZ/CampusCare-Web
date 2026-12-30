"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react"
import {
  IconAlertCircle,
  IconCheck,
  IconCloudUpload,
  IconPhoto,
  IconTrash,
  IconX,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import {
  ANNOUNCEMENT_IMAGE_ACCEPT,
  formatFileSize,
  isImageMime,
  validateAnnouncementImageFile,
} from "@/lib/attachments/file-types"
import { cn } from "@/lib/utils"
import type { AnnouncementAttachment } from "@/types/announcement"

export type PendingAttachment = {
  key: string
  file: File
  previewUrl: string | null
  status: "ready" | "error"
  error?: string
}

export function AnnouncementAttachmentPicker({
  existing,
  pending,
  onPendingChange,
  removedIds,
  onRemovedIdsChange,
  disabled,
}: {
  existing: AnnouncementAttachment[]
  pending: PendingAttachment[]
  onPendingChange: (files: PendingAttachment[]) => void
  removedIds: string[]
  onRemovedIdsChange: (ids: string[]) => void
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef(0)
  const pendingRef = useRef(pending)
  pendingRef.current = pending
  const [isDragging, setIsDragging] = useState(false)

  const visibleExisting = useMemo(
    () => existing.filter((item) => !removedIds.includes(item.id)),
    [existing, removedIds]
  )
  const totalCount = visibleExisting.length + pending.length
  const hasAttachments = totalCount > 0

  // Revoke remaining object URLs only on unmount (individual removals revoke immediately).
  useEffect(() => {
    return () => {
      for (const item of pendingRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  function addFiles(fileList: FileList | File[] | null) {
    if (!fileList || disabled) return
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList)
    if (files.length === 0) return

    const next: PendingAttachment[] = [...pending]
    for (const file of files) {
      const error = validateAnnouncementImageFile(file)
      next.push({
        key: `${file.name}-${file.size}-${file.lastModified}-${crypto.randomUUID()}`,
        file,
        previewUrl:
          !error && isImageMime(file.type) ? URL.createObjectURL(file) : null,
        status: error ? "error" : "ready",
        error: error ?? undefined,
      })
    }
    onPendingChange(next)
  }

  function removePending(key: string) {
    const target = pending.find((item) => item.key === key)
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
    onPendingChange(pending.filter((item) => item.key !== key))
  }

  function openPicker() {
    if (disabled) return
    inputRef.current?.click()
  }

  function onDropzoneKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    event.dataTransfer.dropEffect = "copy"
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setIsDragging(false)
    if (disabled) return
    if (event.dataTransfer.files?.length) {
      addFiles(event.dataTransfer.files)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-foreground">Attachments</p>
          {hasAttachments ? (
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
              {totalCount} {totalCount === 1 ? "image" : "images"}
            </span>
          ) : null}
        </div>
        <span className="text-[11px] text-muted-foreground">
          JPG, PNG, WEBP · Max 5 MB
        </span>
      </div>

      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload announcement images. Drag and drop or click to browse."
        aria-disabled={disabled || undefined}
        onClick={openPicker}
        onKeyDown={onDropzoneKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed text-center transition-all duration-150 outline-none",
          "focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
          hasAttachments ? "gap-1.5 px-4 py-4" : "gap-2.5 px-4 py-7",
          isDragging
            ? "border-primary bg-primary/[0.05] ring-2 ring-primary/15"
            : "border-border bg-muted/25 hover:border-primary/50 hover:bg-muted/45",
          disabled && "pointer-events-none opacity-50"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={ANNOUNCEMENT_IMAGE_ACCEPT}
          multiple
          disabled={disabled}
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ""
          }}
        />
        <div
          className={cn(
            "flex items-center justify-center rounded-full border transition-colors",
            hasAttachments ? "size-9" : "size-11",
            isDragging
              ? "border-primary/30 bg-primary/15 text-primary"
              : "border-border bg-background text-muted-foreground group-hover:border-primary/30 group-hover:text-primary"
          )}
        >
          <IconCloudUpload
            className={hasAttachments ? "size-4" : "size-5"}
            stroke={1.75}
            aria-hidden
          />
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            {isDragging ? (
              "Drop images here to attach"
            ) : (
              <>
                <span className="text-primary underline-offset-2 group-hover:underline">
                  Click to upload
                </span>{" "}
                <span className="font-normal text-muted-foreground">
                  or drag and drop
                </span>
              </>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Images only (JPG, PNG, WEBP) · up to 5 MB each
          </p>
        </div>
      </div>

      {hasAttachments ? (
        <ul className="space-y-2">
          {visibleExisting.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-xl border bg-background px-3 py-2.5 transition-colors hover:bg-muted/20"
            >
              {item.kind === "image" && item.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.url}
                  alt={item.fileName}
                  className="size-11 shrink-0 rounded-lg object-cover ring-1 ring-border/60"
                />
              ) : (
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-muted/40">
                  <IconPhoto className="size-5 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {item.fileName}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                  <span>{formatFileSize(item.fileSize)}</span>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <IconCheck className="size-3" aria-hidden />
                    Saved
                  </span>
                </p>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                disabled={disabled}
                onClick={() => onRemovedIdsChange([...removedIds, item.id])}
                aria-label={`Remove ${item.fileName}`}
              >
                <IconTrash className="size-4" />
              </Button>
            </li>
          ))}

          {pending.map((item) => {
            const isError = item.status === "error"
            return (
              <li
                key={item.key}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                  isError
                    ? "border-destructive/40 bg-destructive/[0.04]"
                    : "bg-background hover:bg-muted/20"
                )}
              >
                {item.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="size-11 shrink-0 rounded-lg object-cover ring-1 ring-border/60"
                  />
                ) : (
                  <div
                    className={cn(
                      "flex size-11 shrink-0 items-center justify-center rounded-lg border",
                      isError
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "bg-muted/40 text-muted-foreground"
                    )}
                  >
                    {isError ? (
                      <IconAlertCircle className="size-5" aria-hidden />
                    ) : (
                      <IconPhoto className="size-5" aria-hidden />
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {item.file.name}
                  </p>
                  <p
                    className={cn(
                      "text-xs tabular-nums",
                      isError ? "text-destructive" : "text-muted-foreground"
                    )}
                  >
                    {formatFileSize(item.file.size)} ·{" "}
                    {isError ? item.error : "Ready to upload"}
                  </p>
                </div>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  disabled={disabled}
                  onClick={() => removePending(item.key)}
                  aria-label={`Remove ${item.file.name}`}
                >
                  <IconX className="size-4" />
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
