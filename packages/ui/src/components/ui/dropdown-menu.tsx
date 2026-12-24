"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"

const DropdownMenuContext = React.createContext<{
    open: boolean
    setOpen: (open: boolean) => void
    containerRef: React.RefObject<HTMLDivElement | null>
    contentRef: React.RefObject<HTMLDivElement | null>
} | null>(null)

export function DropdownMenu({
    children,
    onOpenChange,
}: {
    children: React.ReactNode
    onOpenChange?: (open: boolean) => void
}) {
    const [open, setOpen] = React.useState(false)
    const containerRef = React.useRef<HTMLDivElement>(null)
    const contentRef = React.useRef<HTMLDivElement>(null)
    const onOpenChangeRef = React.useRef(onOpenChange)

    React.useEffect(() => {
        onOpenChangeRef.current = onOpenChange
    }, [onOpenChange])

    React.useEffect(() => {
        onOpenChangeRef.current?.(open)
    }, [open])

    React.useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (containerRef.current && !containerRef.current.contains(target) && !contentRef.current?.contains(target)) {
                setOpen(false)
            }
        }
        if (open) {
            document.addEventListener("mousedown", handleClickOutside)
        }
        return () => document.removeEventListener("mousedown", handleClickOutside)
    }, [open])

    return (
            <DropdownMenuContext.Provider value={{ open, setOpen, containerRef, contentRef }}>
            <div className="relative inline-block" ref={containerRef} data-dropdown-container>
                {children}
            </div>
        </DropdownMenuContext.Provider>
    )
}

export function DropdownMenuTrigger({
    children,
    asChild
}: {
    children: React.ReactNode
    asChild?: boolean
}) {
    const context = React.useContext(DropdownMenuContext)
    if (!context) throw new Error("DropdownMenuTrigger must be used within DropdownMenu")

    const handleClick = (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        context.setOpen(!context.open)
    }

    if (asChild && React.isValidElement(children)) {
        return React.cloneElement(children as React.ReactElement<any>, {
            onClick: handleClick,
            "aria-expanded": context.open,
            "data-dropdown-trigger": "",
        })
    }

    return (
        <div onClick={handleClick} className="cursor-pointer">
            {children}
        </div>
    )
}

export function DropdownMenuContent({
    children,
    align = "end",
    className,
    sideOffset,
    width = 288,
    dialogLabel
}: {
    children: React.ReactNode
    align?: "start" | "end"
    className?: string
    sideOffset?: number
    width?: number
    dialogLabel?: string
}) {
    const context = React.useContext(DropdownMenuContext)
    if (!context) throw new Error("DropdownMenuContent must be used within DropdownMenu")

    const [position, setPosition] = React.useState<React.CSSProperties | null>(null)
    const contentRef = context.contentRef
    const mounted = position !== null

    React.useEffect(() => {
        if (!context.open || !mounted || !dialogLabel) return
        contentRef.current?.focus()
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            context.setOpen(false)
            context.containerRef.current?.querySelector<HTMLElement>("[data-dropdown-trigger]")?.focus()
        }
        document.addEventListener("keydown", closeOnEscape)
        return () => document.removeEventListener("keydown", closeOnEscape)
    }, [context.open, context.setOpen, context.containerRef, mounted, dialogLabel])

    React.useEffect(() => {
        if (!context.open) return

        const updatePosition = () => {
            const container = context.containerRef.current
            if (!container) return

            const rect = container.getBoundingClientRect()
            const margin = 12
            const offset = sideOffset ?? 4
            const panelWidth = Math.min(width, window.innerWidth - margin * 2)
            const anchorLeft = align === "end" ? rect.right - panelWidth : rect.left
            const left = Math.min(Math.max(margin, anchorLeft), window.innerWidth - margin - panelWidth)
            const below = window.innerHeight - rect.bottom - offset - margin
            const above = rect.top - offset - margin
            const openAbove = !!dialogLabel && below < 260 && above > below

            setPosition({
                left,
                width: panelWidth,
                ...(openAbove ? { bottom: window.innerHeight - rect.top + offset } : { top: rect.bottom + offset }),
                ...(dialogLabel ? { maxHeight: Math.max(0, openAbove ? above : below) } : {})
            })
        }

        updatePosition()
        window.addEventListener('resize', updatePosition)
        window.addEventListener('scroll', updatePosition)

        return () => {
            window.removeEventListener('resize', updatePosition)
            window.removeEventListener('scroll', updatePosition)
        }
    }, [context.open, align, sideOffset, width, dialogLabel])

    if (!context.open || !position) return null

    return createPortal(
        <div
            ref={contentRef}
            role={dialogLabel ? "dialog" : undefined}
            aria-label={dialogLabel}
            tabIndex={dialogLabel ? -1 : undefined}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            className={cn(
                "fixed z-[10000] overflow-hidden rounded-[20px] border border-slate-200 bg-white p-1 shadow-xl shadow-slate-200/50 outline-none dark:border-slate-800 dark:bg-slate-950 dark:shadow-none animate-in fade-in zoom-in-95 duration-150",
                className
            )}
            style={position}
        >
            {children}
        </div>,
        document.body
    )
}

export function DropdownMenuLabel({
    children,
    className
}: {
    children: React.ReactNode
    className?: string
}) {
    return (
        <div className={cn("px-2 py-1.5 text-sm font-semibold", className)}>
            {children}
        </div>
    )
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
    return <div className={cn("-mx-1 my-1 h-px bg-slate-100 dark:bg-slate-800", className)} />
}

export function DropdownMenuItem({
    children,
    onClick,
    className,
    closeOnSelect,
    asChild
}: {
    children: React.ReactNode
    onClick?: () => void
    className?: string
    closeOnSelect?: boolean
    asChild?: boolean
}) {
    const context = React.useContext(DropdownMenuContext)
    if (!context) throw new Error("DropdownMenuItem must be used within DropdownMenu")

    const handleClick = (e: React.MouseEvent) => {
        // Only prevent default if it's NOT a child link or similar
        // Actually, we want to allow navigation but still close the menu
        onClick?.()
        if (closeOnSelect !== false) {
            context.setOpen(false)
            if ((e.currentTarget as HTMLElement).closest('[role="dialog"]')) {
                context.containerRef.current?.querySelector<HTMLElement>("[data-dropdown-trigger]")?.focus()
            }
        }
    }

    const commonProps = {
        onClick: handleClick,
        className: cn(
            "relative flex cursor-pointer select-none items-center rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors hover:bg-slate-100 focus:bg-slate-100 dark:hover:bg-slate-900 dark:focus:bg-slate-900",
            className
        )
    }

    if (asChild && React.isValidElement(children)) {
        return React.cloneElement(children as React.ReactElement<any>, commonProps)
    }

    return (
        <div {...commonProps}>
            {children}
        </div>
    )
}
