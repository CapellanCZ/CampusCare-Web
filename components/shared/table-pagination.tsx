"use client"

import {
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconListNumbers,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { selectItemsRecord } from "@/lib/ui/select-label"
import { cn } from "@/lib/utils"

function buildPageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis"> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  const pages: Array<number | "ellipsis"> = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)

  if (start > 2) pages.push("ellipsis")
  for (let p = start; p <= end; p += 1) {
    pages.push(p)
  }
  if (end < totalPages - 1) pages.push("ellipsis")
  pages.push(totalPages)

  return pages
}

export type PageSizeSelectProps = {
  value: number
  options: readonly number[]
  disabled?: boolean
  onChange: (nextPageSize: number) => void
  className?: string
}

/** Modern rows-per-page dropdown placed in the table filter/toolbar row. */
export function PageSizeSelect({
  value,
  options,
  disabled = false,
  onChange,
  className,
}: PageSizeSelectProps) {
  const normalizedOptions = options.includes(value)
    ? [...options]
    : [...options, value].sort((a, b) => a - b)

  const sizeItems = selectItemsRecord(
    normalizedOptions.map((size) => ({
      value: String(size),
      label: `${size} / page`,
    }))
  )

  return (
    <Select
      value={String(value)}
      items={sizeItems}
      disabled={disabled}
      onValueChange={(next) => {
        const parsed = Number(next)
        if (Number.isFinite(parsed) && parsed > 0 && parsed !== value) {
          onChange(parsed)
        }
      }}
    >
      <SelectTrigger
        aria-label="Rows per page"
        className={cn(
          "h-9 w-[124px] shrink-0 gap-1.5 rounded-lg border-border/80 bg-background px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:border-foreground/20 hover:bg-muted/35 tabular-nums",
          className
        )}
      >
        <IconListNumbers
          className="size-3.5 shrink-0 text-muted-foreground"
          stroke={1.75}
          aria-hidden
        />
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        align="end"
        className="min-w-[132px] rounded-xl border-border/80 p-1 shadow-md"
      >
        {normalizedOptions.map((size) => (
          <SelectItem
            key={size}
            value={String(size)}
            className="rounded-lg py-1.5 text-xs font-medium tabular-nums"
          >
            {size} / page
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export type TablePaginationProps = {
  page: number
  totalPages: number
  totalItems: number
  pageSize: number
  pageSizeOptions?: readonly number[]
  itemLabel?: string
  loading?: boolean
  onPageChange: (nextPage: number) => void
  onPageSizeChange?: (nextPageSize: number) => void
  className?: string
}

export function TablePagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  pageSizeOptions,
  itemLabel = "record",
  loading = false,
  onPageChange,
  onPageSizeChange,
  className,
}: TablePaginationProps) {
  const safeTotalPages = Math.max(1, totalPages)
  const safePage = Math.min(Math.max(1, page), safeTotalPages)
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1
  const end =
    totalItems === 0 ? 0 : Math.min(safePage * pageSize, totalItems)
  const pageNumbers = buildPageNumbers(safePage, safeTotalPages)
  const pluralLabel = totalItems === 1 ? itemLabel : `${itemLabel}s`

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t border-border/80 bg-muted/15 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5",
        className
      )}
    >
      <p
        className="text-xs text-muted-foreground tabular-nums sm:text-[13px]"
        role="status"
      >
        {totalItems === 0 ? (
          <>0 {pluralLabel}</>
        ) : (
          <>
            Showing{" "}
            <span className="font-medium text-foreground">
              {start}–{end}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">{totalItems}</span>{" "}
            {pluralLabel}
          </>
        )}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-3">
        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange ? (
          <PageSizeSelect
            value={pageSize}
            options={pageSizeOptions}
            disabled={loading}
            onChange={onPageSizeChange}
            className="h-8 w-[116px]"
          />
        ) : null}

        <nav
          aria-label="Table pagination"
          className="flex items-center justify-between gap-1 sm:justify-end"
        >
        <span className="text-xs text-muted-foreground tabular-nums sm:hidden">
          Page {safePage} of {safeTotalPages}
        </span>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="hidden size-8 bg-background sm:inline-flex"
            disabled={safePage <= 1 || loading}
            onClick={() => onPageChange(1)}
            aria-label="First page"
          >
            <IconChevronsLeft className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-8 bg-background"
            disabled={safePage <= 1 || loading}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label="Previous page"
          >
            <IconChevronLeft className="size-4" aria-hidden />
          </Button>

          <div className="hidden items-center gap-1 sm:flex">
            {pageNumbers.map((entry, index) =>
              entry === "ellipsis" ? (
                <span
                  key={`ellipsis-${index}`}
                  className="px-1.5 text-xs text-muted-foreground select-none"
                  aria-hidden
                >
                  …
                </span>
              ) : (
                <Button
                  key={entry}
                  type="button"
                  size="sm"
                  variant={entry === safePage ? "default" : "outline"}
                  className={cn(
                    "h-8 min-w-8 px-2 text-xs tabular-nums",
                    entry !== safePage && "bg-background"
                  )}
                  disabled={loading}
                  aria-current={entry === safePage ? "page" : undefined}
                  onClick={() => {
                    if (entry !== safePage) onPageChange(entry)
                  }}
                >
                  {entry}
                </Button>
              )
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-8 bg-background"
            disabled={safePage >= safeTotalPages || loading}
            onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
            aria-label="Next page"
          >
            <IconChevronRight className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="hidden size-8 bg-background sm:inline-flex"
            disabled={safePage >= safeTotalPages || loading}
            onClick={() => onPageChange(safeTotalPages)}
            aria-label="Last page"
          >
            <IconChevronsRight className="size-4" aria-hidden />
          </Button>
        </div>
      </nav>
      </div>
    </div>
  )
}
