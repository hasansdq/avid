"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { XIcon, Maximize2, Minimize2 } from "lucide-react"

import { cn } from "@/lib/utils"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  expandable = false,
  style,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  expandable?: boolean
}) {
  const [expanded, setExpanded] = React.useState(false)
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "bg-dialog text-dialog-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-lg border shadow-lg duration-200 sm:max-w-lg",
          className,
          // پوسته‌ی بیرونی هرگز اسکرول نمی‌شود — کلاس‌های overflow فراخوان
          // (که برای «بدنه» در نظر گرفته شده‌اند) با این کلاسِ پایانی از پوسته
          // حذف می‌شوند تا اسکرول‌بار دوبل و فضای خالی زیر دکمه‌ها رخ ندهد.
          // (توضیح: عناصر absoluteِ داخل بدنه — مثل input مخفی sr-only —
          // بلوک دربرگیرنده‌شان همین پوسته‌ی fixed است و scrollHeight آن را
          // بزرگ می‌کنند؛ اگر پوسته اسکرول‌پذیر باشد اسکرول‌بار دوم ظاهر می‌شود.)
          "overflow-hidden",
          expandable && "[&_[data-slot=dialog-header]]:pr-20"
        )}
        {...props}
        onCloseAutoFocus={(event) => { setExpanded(false); onCloseAutoFocus?.(event) }}
        style={expanded ? { ...style, top: 0, left: 0, transform: "none", translate: "none", width: "100%", maxWidth: "100%", height: "100dvh", maxHeight: "100dvh", borderRadius: 0 } : style}
      >
        {/*
          ناحیه‌ی اسکرول دیالوگ — پنجره هرگز از صفحه‌ی نمایش بیرون نمی‌زند:
          بدنه داخل همین ناحیه اسکرول می‌شود و دکمه‌ی ضربدر/تمام‌صفحه (خارج از
          ناحیه) همیشه بالای پنجره قابل دسترس می‌مانند.
          کلاسِ فراخوان روی «بدنه» هم اعمال می‌شود تا غالبی‌هایی مثل p-0/gap-0
          که برای چیدمانِ فرزندان داده می‌شوند، همان رفتار قبلی را داشته باشند.
        */}
        <div
          data-slot="dialog-body"
          className={cn(
            "grid content-start flex-1 gap-4 p-6",
            className,
            "overflow-y-auto"
          )}
        >
          {children}
        </div>
        {expandable && (
          <button type="button" aria-label={expanded ? "کوچک کردن پنجره" : "تمام‌صفحه کردن پنجره"} title={expanded ? "کوچک کردن پنجره" : "تمام‌صفحه کردن پنجره"} aria-pressed={expanded}
            onClick={() => setExpanded(v => !v)}
            className="absolute top-3 right-11 flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        )}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
