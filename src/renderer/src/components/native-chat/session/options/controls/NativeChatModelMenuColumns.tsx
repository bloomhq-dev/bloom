/** Steps beside the models; over them where the menu is narrow. */
export function NativeChatModelMenuColumns({
  steps,
  children
}: {
  steps: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return steps ? (
    <div className="scrollbar-sleek flex min-h-0 flex-col overflow-x-hidden overflow-y-auto @lg/menu:flex-row">
      {steps}
      <div className="flex min-w-0 shrink-0 flex-col @lg/menu:flex-1">{children}</div>
    </div>
  ) : (
    <>{children}</>
  )
}
