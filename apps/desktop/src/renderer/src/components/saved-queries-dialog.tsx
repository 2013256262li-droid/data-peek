import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import {
  Bookmark,
  Copy,
  Play,
  Trash2,
  Search,
  X,
  Pencil,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Hash,
  Clock,
  BarChart3,
  SortAsc,
  Tag,
  Filter,
  Loader2,
  AlertCircle,
  RefreshCw
} from 'lucide-react'
import { Button, Badge, Input, Dialog, DialogContent, DialogHeader, DialogTitle, ScrollArea, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, Collapsible, CollapsibleContent, CollapsibleTrigger, cn, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Alert, AlertDescription, AlertTitle } from '@data-peek/ui'

import { useSavedQueryStore, useConnectionStore, useTabStore } from '@/stores'
import type { SavedQuery } from '@shared/index'

interface SavedQueriesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onEditQuery?: (query: SavedQuery) => void
}

interface TagFilter {
  tag: string
  mode: 'include' | 'exclude'
}

function formatRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diffMs = now - timestamp
  const diffMins = Math.floor(diffMs / (1000 * 60))
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(timestamp).toLocaleDateString()
}

function getQueryType(query: string): string {
  const normalized = query.trim().toUpperCase()
  if (normalized.startsWith('SELECT')) return 'SELECT'
  if (normalized.startsWith('INSERT')) return 'INSERT'
  if (normalized.startsWith('UPDATE')) return 'UPDATE'
  if (normalized.startsWith('DELETE')) return 'DELETE'
  if (normalized.startsWith('CREATE')) return 'CREATE'
  if (normalized.startsWith('ALTER')) return 'ALTER'
  if (normalized.startsWith('DROP')) return 'DROP'
  if (normalized.startsWith('EXPLAIN')) return 'EXPLAIN'
  return 'SQL'
}

function getQueryTypeColor(type: string): string {
  switch (type) {
    case 'SELECT':
      return 'bg-blue-500/10 text-blue-500 border-blue-500/20'
    case 'INSERT':
      return 'bg-green-500/10 text-green-500 border-green-500/20'
    case 'UPDATE':
      return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20'
    case 'DELETE':
      return 'bg-red-500/10 text-red-500 border-red-500/20'
    case 'CREATE':
    case 'ALTER':
    case 'DROP':
      return 'bg-purple-500/10 text-purple-500 border-purple-500/20'
    case 'EXPLAIN':
      return 'bg-orange-500/10 text-orange-500 border-orange-500/20'
    default:
      return 'bg-muted text-muted-foreground border-border'
  }
}

type SortOption = 'name' | 'created' | 'lastUsed' | 'usageCount'

const STORAGE_KEY = 'data-peek:saved-queries-ui-state'

interface UIState {
  searchQuery: string
  selectedFolder: string
  selectedTags: TagFilter[]
  sortBy: SortOption
  expandedFolders: string[]
}

const DEFAULT_UI_STATE: UIState = {
  searchQuery: '',
  selectedFolder: 'all',
  selectedTags: [],
  sortBy: 'lastUsed',
  expandedFolders: ['(ungrouped)']
}

function loadUIState(): UIState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return { ...DEFAULT_UI_STATE, ...JSON.parse(stored) }
    }
  } catch {
    // ignore parse errors
  }
  return DEFAULT_UI_STATE
}

function saveUIState(state: Partial<UIState>) {
  try {
    const current = loadUIState()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...state }))
  } catch {
    // ignore storage errors
  }
}

export function SavedQueriesDialog({ open, onOpenChange, onEditQuery }: SavedQueriesDialogProps) {
  const savedQueries = useSavedQueryStore((s) => s.savedQueries)
  const isInitialized = useSavedQueryStore((s) => s.isInitialized)
  const isLoading = useSavedQueryStore((s) => s.isLoading)
  const error = useSavedQueryStore((s) => s.error)
  const initializeSavedQueries = useSavedQueryStore((s) => s.initializeSavedQueries)
  const deleteSavedQuery = useSavedQueryStore((s) => s.deleteSavedQuery)
  const incrementUsage = useSavedQueryStore((s) => s.incrementUsage)
  const getFolders = useSavedQueryStore((s) => s.getFolders)
  const getTags = useSavedQueryStore((s) => s.getTags)

  const connections = useConnectionStore((s) => s.connections)
  const activeConnectionId = useConnectionStore((s) => s.activeConnectionId)
  const createQueryTab = useTabStore((s) => s.createQueryTab)
  const updateTabQuery = useTabStore((s) => s.updateTabQuery)

  const [uiState, setUIState] = useState<UIState>(() => loadUIState())
  const [showFilterBar, setShowFilterBar] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const { searchQuery, selectedFolder, selectedTags, sortBy, expandedFolders } = uiState

  const updateUIState = useCallback((updates: Partial<UIState>) => {
    setUIState((prev) => {
      const next = { ...prev, ...updates }
      saveUIState(next)
      return next
    })
  }, [])

  const toggleFolderExpanded = useCallback((folder: string) => {
    updateUIState({
      expandedFolders: expandedFolders.includes(folder)
        ? expandedFolders.filter((f) => f !== folder)
        : [...expandedFolders, folder]
    })
  }, [expandedFolders, updateUIState])

  // Initialize on open
  useEffect(() => {
    if (open && !isInitialized) {
      initializeSavedQueries()
    }
    if (open) {
      setUIState(loadUIState())
      setTimeout(() => {
        searchInputRef.current?.focus()
      }, 100)
    }
  }, [open, isInitialized, initializeSavedQueries])

  // Get available folders and tags
  const folders = useMemo(() => getFolders(), [getFolders])
  const tags = useMemo(() => getTags(), [getTags])

  // Calculate tag counts based on current filters (excluding tag filter itself)
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {}

    let baseResult = savedQueries

    // Apply search filter
    if (searchQuery) {
      const lowerSearch = searchQuery.toLowerCase()
      baseResult = baseResult.filter(
        (q) =>
          q.name.toLowerCase().includes(lowerSearch) ||
          q.query.toLowerCase().includes(lowerSearch) ||
          q.description?.toLowerCase().includes(lowerSearch)
      )
    }

    // Apply folder filter
    if (selectedFolder !== 'all') {
      if (selectedFolder === '(ungrouped)') {
        baseResult = baseResult.filter((q) => !q.folder)
      } else {
        baseResult = baseResult.filter((q) => q.folder === selectedFolder)
      }
    }

    baseResult.forEach((q) => {
      q.tags.forEach((tag) => {
        counts[tag] = (counts[tag] || 0) + 1
      })
    })

    return counts
  }, [savedQueries, searchQuery, selectedFolder])

  // Filter and sort queries
  const filteredQueries = useMemo(() => {
    let result = savedQueries

    // Search filter
    if (searchQuery) {
      const lowerSearch = searchQuery.toLowerCase()
      result = result.filter(
        (q) =>
          q.name.toLowerCase().includes(lowerSearch) ||
          q.query.toLowerCase().includes(lowerSearch) ||
          q.description?.toLowerCase().includes(lowerSearch)
      )
    }

    // Folder filter
    if (selectedFolder !== 'all') {
      if (selectedFolder === '(ungrouped)') {
        result = result.filter((q) => !q.folder)
      } else {
        result = result.filter((q) => q.folder === selectedFolder)
      }
    }

    // Tag filter - support multi-tag filtering
    if (selectedTags.length > 0) {
      result = result.filter((q) => {
        const includeTags = selectedTags.filter((t) => t.mode === 'include').map((t) => t.tag)
        const excludeTags = selectedTags.filter((t) => t.mode === 'exclude').map((t) => t.tag)

        // Exclude tags first
        if (excludeTags.some((tag) => q.tags.includes(tag))) {
          return false
        }

        // Include tags: must include ALL include tags
        if (includeTags.length > 0) {
          return includeTags.every((tag) => q.tags.includes(tag))
        }

        return true
      })
    }

    // Sort
    result = [...result].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'created':
          return b.createdAt - a.createdAt
        case 'lastUsed':
          return (b.lastUsedAt || 0) - (a.lastUsedAt || 0)
        case 'usageCount':
          return b.usageCount - a.usageCount
        default:
          return 0
      }
    })

    return result
  }, [savedQueries, searchQuery, selectedFolder, selectedTags, sortBy])

  // Group by folder
  const groupedQueries = useMemo(() => {
    const groups: { folder: string; queries: SavedQuery[] }[] = []
    const folderMap = new Map<string, SavedQuery[]>()

    filteredQueries.forEach((q) => {
      const folder = q.folder || '(ungrouped)'
      if (!folderMap.has(folder)) {
        folderMap.set(folder, [])
      }
      folderMap.get(folder)!.push(q)
    })

    // Sort folders: named folders first, then ungrouped
    const sortedFolders = Array.from(folderMap.keys()).sort((a, b) => {
      if (a === '(ungrouped)') return 1
      if (b === '(ungrouped)') return -1
      return a.localeCompare(b)
    })

    sortedFolders.forEach((folder) => {
      groups.push({ folder, queries: folderMap.get(folder)! })
    })

    return groups
  }, [filteredQueries])

  // Tag management
  const toggleTagInclude = useCallback(
    (tag: string) => {
      const existingTag = selectedTags.find((t) => t.tag === tag)
      if (existingTag) {
        if (existingTag.mode === 'include') {
          // Remove tag filter entirely
          updateUIState({
            selectedTags: selectedTags.filter((t) => t.tag !== tag)
          })
        } else {
          // Switch from exclude to include
          updateUIState({
            selectedTags: selectedTags.map((t) =>
              t.tag === tag ? { tag, mode: 'include' as const } : t
            )
          })
        }
      } else {
        // Add new include tag
        updateUIState({
          selectedTags: [...selectedTags, { tag, mode: 'include' }]
        })
      }
    },
    [selectedTags, updateUIState]
  )

  const toggleTagExclude = useCallback(
    (e: React.MouseEvent, tag: string) => {
      e.preventDefault()
      e.stopPropagation()
      const existingTag = selectedTags.find((t) => t.tag === tag)
      if (existingTag) {
        if (existingTag.mode === 'exclude') {
          // Remove tag filter entirely
          updateUIState({
            selectedTags: selectedTags.filter((t) => t.tag !== tag)
          })
        } else {
          // Switch from include to exclude
          updateUIState({
            selectedTags: selectedTags.map((t) =>
              t.tag === tag ? { tag, mode: 'exclude' as const } : t
            )
          })
        }
      } else {
        // Add new exclude tag
        updateUIState({
          selectedTags: [...selectedTags, { tag, mode: 'exclude' }]
        })
      }
    },
    [selectedTags, updateUIState]
  )

  const clearTagFilter = useCallback(
    (tag: string) => {
      updateUIState({
        selectedTags: selectedTags.filter((t) => t.tag !== tag)
      })
    },
    [selectedTags, updateUIState]
  )

  const clearAllFilters = useCallback(() => {
    updateUIState({
      searchQuery: '',
      selectedFolder: 'all',
      selectedTags: []
    })
  }, [updateUIState])

  const handleLoadQuery = useCallback(
    (query: SavedQuery) => {
      const targetConnectionId = query.connectionId || activeConnectionId
      if (!targetConnectionId) return

      const tabId = createQueryTab(targetConnectionId)
      updateTabQuery(tabId, query.query)
      incrementUsage(query.id)
      onOpenChange(false)
    },
    [activeConnectionId, createQueryTab, updateTabQuery, incrementUsage, onOpenChange]
  )

  const handleCopyQuery = useCallback((query: string) => {
    navigator.clipboard.writeText(query)
  }, [])

  const handleDeleteQuery = useCallback(
    async (id: string) => {
      setIsDeleting(true)
      try {
        await deleteSavedQuery(id)
      } finally {
        setIsDeleting(false)
        setDeleteConfirmId(null)
      }
    },
    [deleteSavedQuery]
  )

  const getConnectionName = useCallback(
    (connectionId?: string) => {
      if (!connectionId) return null
      const conn = connections.find((c) => c.id === connectionId)
      return conn?.name || null
    },
    [connections]
  )

  const getTagFilterMode = (tag: string): TagFilter['mode'] | null => {
    const filter = selectedTags.find((t) => t.tag === tag)
    return filter?.mode || null
  }

  const hasActiveFilters = searchQuery || selectedFolder !== 'all' || selectedTags.length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-4 py-3 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Bookmark className="size-4" />
            Saved Queries
            <Badge variant="secondary" className="ml-2">
              {filteredQueries.length} {filteredQueries.length === 1 ? 'query' : 'queries'}
            </Badge>
            {isLoading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          </DialogTitle>
        </DialogHeader>

        {/* Error State */}
        {error && (
          <Alert variant="destructive" className="mx-4 mt-3 mb-0">
            <AlertCircle className="size-4" />
            <AlertTitle>Error loading saved queries</AlertTitle>
            <AlertDescription className="flex items-center justify-between">
              <span className="text-xs">{error}</span>
              <Button
                variant="outline"
                size="sm"
                className="h-6 text-xs"
                onClick={() => {
                  useSavedQueryStore.setState({ error: null, isInitialized: false })
                  initializeSavedQueries()
                }}
              >
                <RefreshCw className="size-3 mr-1" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Search and Filters */}
        <div className="px-4 py-3 border-b space-y-3 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="text"
              placeholder="Search saved queries by name, SQL, or description..."
              value={searchQuery}
              onChange={(e) => updateUIState({ searchQuery: e.target.value })}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              className={cn(
                'pl-9 pr-9',
                searchFocused && 'ring-2 ring-offset-0'
              )}
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 size-7"
                onClick={() => updateUIState({ searchQuery: '' })}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>

          {/* Main filter controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={selectedFolder} onValueChange={(v) => updateUIState({ selectedFolder: v })}>
              <SelectTrigger className="w-[160px] h-8 text-xs">
                <FolderOpen className="size-3 mr-1.5" />
                <SelectValue placeholder="All folders" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All folders</SelectItem>
                <SelectItem value="(ungrouped)">Ungrouped</SelectItem>
                {folders.map((folder) => (
                  <SelectItem key={folder} value={folder}>
                    {folder}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={sortBy}
              onValueChange={(v) => updateUIState({ sortBy: v as SortOption })}
            >
              <SelectTrigger className="w-[130px] h-8 text-xs">
                <SortAsc className="size-3 mr-1.5" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lastUsed">Last used</SelectItem>
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="created">Created</SelectItem>
                <SelectItem value="usageCount">Most used</SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={clearAllFilters}>
                <X className="size-3 mr-1" />
                Clear filters
              </Button>
            )}
          </div>

          {/* Tag filter bar */}
          {tags.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <Tag className="size-3 text-muted-foreground shrink-0" />
                {tags.map((tag) => {
                  const mode = getTagFilterMode(tag)
                  const count = tagCounts[tag] || 0
                  return (
                    <TooltipProvider key={tag}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant={mode ? 'default' : 'secondary'}
                            className={cn(
                              'cursor-pointer select-none text-xs gap-1 px-2 py-0.5 shrink-0',
                              mode === 'include' && 'bg-blue-500 hover:bg-blue-600',
                              mode === 'exclude' && 'bg-red-500 hover:bg-red-600',
                              !mode && 'hover:bg-muted-foreground/20'
                            )}
                            onClick={() => toggleTagInclude(tag)}
                            onContextMenu={(e) => toggleTagExclude(e, tag)}
                          >
                            {mode === 'exclude' && <span className="opacity-70">—</span>}
                            {tag}
                            <span
                              className={cn(
                                'text-[10px] px-1 rounded',
                                mode ? 'bg-black/20' : 'bg-muted-foreground/10'
                              )}
                            >
                              {count}
                            </span>
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="text-xs">
                          <p>Click to include queries with this tag</p>
                          <p className="text-muted-foreground">Right-click to exclude</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )
                })}
              </div>

              {/* Active tag filter chips */}
              {selectedTags.length > 0 && (
                <div className="flex items-center gap-1.5 pt-1 border-t border-border/50">
                  <Filter className="size-3 text-muted-foreground shrink-0" />
                  <span className="text-xs text-muted-foreground mr-1">Active filters:</span>
                  {selectedTags.map(({ tag, mode }) => (
                    <Badge
                      key={tag}
                      variant="default"
                      className={cn(
                        'text-xs gap-1 px-2 py-0.5 shrink-0',
                        mode === 'include' && 'bg-blue-500',
                        mode === 'exclude' && 'bg-red-500'
                      )}
                    >
                      {mode === 'include' ? '+' : '—'}
                      {tag}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-4 hover:bg-black/20 rounded-full ml-1"
                        onClick={() => clearTagFilter(tag)}
                      >
                        <X className="size-3" />
                      </Button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Query List */}
        <ScrollArea className="flex-1">
          <div className="p-4 space-y-4">
            {groupedQueries.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                {savedQueries.length === 0 ? (
                  <div className="space-y-3">
                    <div className="size-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto">
                      <Bookmark className="size-8 opacity-50" />
                    </div>
                    <div>
                      <h3 className="font-medium text-foreground">No saved queries yet</h3>
                      <p className="text-sm mt-1">
                        Save a query from the editor to see it here
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground/70">
                      <p>Tip: Use tags and folders to organize your queries</p>
                    </div>
                  </div>
                ) : hasActiveFilters ? (
                  <div className="space-y-3">
                    <div className="size-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto">
                      <Search className="size-8 opacity-50" />
                    </div>
                    <div>
                      <h3 className="font-medium text-foreground">No queries match your filters</h3>
                      <p className="text-sm mt-1">
                        Try adjusting your search or filter criteria
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={clearAllFilters}>
                      Clear all filters
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Bookmark className="size-8 mx-auto opacity-50" />
                    <p>No saved queries available</p>
                  </div>
                )}
              </div>
            ) : (
              groupedQueries.map((group) => (
                <Collapsible
                  key={group.folder}
                  open={expandedFolders.includes(group.folder)}
                  onOpenChange={() => toggleFolderExpanded(group.folder)}
                >
                  <CollapsibleTrigger className="flex items-center gap-2 w-full text-left hover:bg-muted/50 rounded-md px-2 py-1.5 transition-colors">
                    {expandedFolders.has(group.folder) ? (
                      <ChevronDown className="size-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 text-muted-foreground" />
                    )}
                    <FolderOpen className="size-4 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      {group.folder === '(ungrouped)' ? 'Ungrouped' : group.folder}
                    </span>
                    <Badge variant="secondary" className="ml-auto text-[10px]">
                      {group.queries.length}
                    </Badge>
                  </CollapsibleTrigger>

                  <CollapsibleContent className="mt-2 space-y-2 pl-6">
                    {group.queries.map((query) => {
                      const queryType = getQueryType(query.query)
                      const connectionName = getConnectionName(query.connectionId)
                      const isDeleteConfirming = deleteConfirmId === query.id

                      return (
                        <div
                          key={query.id}
                          className={cn(
                            'group rounded-lg border p-3 transition-all',
                            'hover:bg-muted/50 hover:border-border/80',
                            isDeleteConfirming && 'border-red-200 bg-red-50/50 dark:bg-red-950/10'
                          )}
                        >
                          {isDeleteConfirming ? (
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <AlertCircle className="size-4 text-red-500" />
                                <span className="text-sm text-red-600 dark:text-red-400">
                                  Delete "{query.name}"?
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => setDeleteConfirmId(null)}
                                  disabled={isDeleting}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleDeleteQuery(query.id)}
                                  disabled={isDeleting}
                                >
                                  {isDeleting ? (
                                    <Loader2 className="size-3 mr-1 animate-spin" />
                                  ) : (
                                    <Trash2 className="size-3 mr-1" />
                                  )}
                                  Delete
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                  <span className="font-medium text-sm truncate">{query.name}</span>
                                  <Badge
                                    variant="outline"
                                    className={cn('text-[10px]', getQueryTypeColor(queryType))}
                                  >
                                    {queryType}
                                  </Badge>
                                  {connectionName && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {connectionName}
                                    </Badge>
                                  )}
                                  {query.isPinned && (
                                    <Badge variant="default" className="text-[10px] bg-yellow-500">
                                      Pinned
                                    </Badge>
                                  )}
                                </div>

                                {query.description && (
                                  <p className="text-xs text-muted-foreground mb-1.5 line-clamp-1">
                                    {query.description}
                                  </p>
                                )}

                                <pre className="text-xs font-mono text-foreground/90 whitespace-pre-wrap break-all bg-muted/50 rounded px-2 py-1.5 max-h-[60px] overflow-auto">
                                  {query.query}
                                </pre>

                                <div className="flex items-center gap-3 mt-2 text-[10px] text-muted-foreground">
                                  <span className="flex items-center gap-1">
                                    <Clock className="size-3" />
                                    {query.lastUsedAt
                                      ? formatRelativeTime(query.lastUsedAt)
                                      : 'Never used'}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <BarChart3 className="size-3" />
                                    {query.usageCount} uses
                                  </span>
                                  {query.tags.length > 0 && (
                                    <div className="flex items-center gap-1">
                                      {query.tags.map((tag) => (
                                        <Badge
                                          key={tag}
                                          variant="secondary"
                                          className="text-[9px] px-1 py-0 cursor-pointer hover:bg-muted-foreground/20"
                                          onClick={() => toggleTagInclude(tag)}
                                        >
                                          {tag}
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="size-7"
                                        onClick={() => handleLoadQuery(query)}
                                      >
                                        <Play className="size-3.5" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Open in new tab</TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>

                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="size-7"
                                        onClick={() => handleCopyQuery(query.query)}
                                      >
                                        <Copy className="size-3.5" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Copy query</TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>

                                {onEditQuery && (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="size-7"
                                          onClick={() => onEditQuery(query)}
                                        >
                                          <Pencil className="size-3.5" />
                                        </Button>
                                      </TooltipTrigger>
                                      <TooltipContent>Edit query</TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}

                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="size-7 text-red-500 hover:text-red-600 hover:bg-red-500/10"
                                        onClick={() => setDeleteConfirmId(query.id)}
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Delete</TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </CollapsibleContent>
                </Collapsible>
              ))
            )}
          </div>
        </ScrollArea>

        {/* Footer - quick stats */}
        <div className="px-4 py-2 border-t bg-muted/30 text-xs text-muted-foreground flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            <span>
              <Tag className="size-3 inline mr-1" />
              {tags.length} {tags.length === 1 ? 'tag' : 'tags'}
            </span>
            <span>
              <FolderOpen className="size-3 inline mr-1" />
              {folders.length} {folders.length === 1 ? 'folder' : 'folders'}
            </span>
          </div>
          <span>
            Total: {savedQueries.length} {savedQueries.length === 1 ? 'query' : 'queries'}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
