param(
  [string]$OutputPath = (Join-Path (Split-Path $PSScriptRoot -Parent) 'tao-zhe-catalog.json')
)

$ErrorActionPreference = 'Stop'

$collections = @(
  @{ id = 1416149926; kind = 'studio' },
  @{ id = 905206471;  kind = 'studio' },
  @{ id = 914664926;  kind = 'studio' },
  @{ id = 917203187;  kind = 'live' },
  @{ id = 1246658516; kind = 'live' },
  @{ id = 905206649;  kind = 'studio' },
  @{ id = 905198155;  kind = 'studio' },
  @{ id = 1551676965; kind = 'studio' },
  @{ id = 1305657580; kind = 'studio' },
  @{ id = 919810942;  kind = 'single' },
  @{ id = 1755670133; kind = 'single' },
  @{ id = 1755669943; kind = 'special' },
  @{ id = 1755670375; kind = 'single' },
  @{ id = 1545904919; kind = 'single' },
  @{ id = 1694877806; kind = 'special' },
  @{ id = 1709253463; kind = 'special' },
  @{ id = 1728199727; kind = 'single' },
  @{ id = 1807733204; kind = 'studio' }
)

function Get-NormalizedTitle([string]$Title) {
  if (-not $Title) { return '' }
  return (($Title.ToLowerInvariant() -replace '\s+', '') -replace '[()\[\]\-]+', '')
}

$tracks = @()
foreach ($collection in $collections) {
  $url = "https://itunes.apple.com/lookup?id=$($collection.id)&entity=song&country=TW&limit=200"
  $response = Invoke-RestMethod -Uri $url -TimeoutSec 120
  $tracks += @($response.results | Where-Object {
    $_.wrapperType -eq 'track' -and $_.trackName -and $_.trackId
  } | ForEach-Object {
    [pscustomobject]@{
      title = [string]$_.trackName
      edition = [string]$collection.kind
      album = [string]$_.collectionName
      year = if ($_.releaseDate) { ([datetime]$_.releaseDate).Year } else { $null }
      trackId = [int64]$_.trackId
      collectionId = [int64]$_.collectionId
      cover = (([string]$_.artworkUrl100) -replace '100x100bb', '600x600bb')
      preview = if ($_.previewUrl) { [string]$_.previewUrl } else { $null }
      storeUrl = [string]$_.trackViewUrl
      normalizedTitle = Get-NormalizedTitle $_.trackName
    }
  })
}

# Keep one representative of compilation duplicates while preserving live and special editions.
$unique = [System.Collections.Generic.List[object]]::new()
$seen = @{}
foreach ($track in ($tracks | Sort-Object year, collectionId, trackId)) {
  $key = if ($track.edition -eq 'live') {
    "$($track.normalizedTitle)|$($track.edition)|$($track.collectionId)"
  } else {
    "$($track.normalizedTitle)|$($track.edition)"
  }
  if (-not $seen.ContainsKey($key)) {
    $seen[$key] = $true
    $unique.Add($track)
  }
}

$result = [ordered]@{
  artist = ([char]0x9676) + ([char]0x5586)
  generatedAt = (Get-Date).ToUniversalTime().ToString('o')
  trendSource = 'eason'
  trendSourceNote = 'Trend data remains Eason Chan data and does not change with the catalog artist.'
  source = 'Apple Music iTunes Search API'
  rules = [ordered]@{
    include = @('original studio albums', 'official live albums', 'official singles', 'remastered or special versions')
    exclude = @('duplicate tracks from compilations', 'tracks not performed by Tao Zhe')
    preserve = @('studio and live versions with the same title', 'special editions as separate entries')
  }
  counts = [ordered]@{
    fetched = $tracks.Count
    unique = $unique.Count
    studio = @($unique | Where-Object edition -eq 'studio').Count
    live = @($unique | Where-Object edition -eq 'live').Count
    single = @($unique | Where-Object edition -eq 'single').Count
    special = @($unique | Where-Object edition -eq 'special').Count
  }
  tracks = $unique
}

$parent = Split-Path $OutputPath -Parent
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$json = $result | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($OutputPath, $json + "`n", [System.Text.UTF8Encoding]::new($false))
Write-Output "fetched=$($tracks.Count) unique=$($unique.Count) output=$OutputPath"
