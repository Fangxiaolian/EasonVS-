param(
  [string]$OutputPath = (Join-Path (Split-Path $PSScriptRoot -Parent) 'eason-catalog.json'),
  [string]$Country = 'HK'
)

$ErrorActionPreference = 'Stop'
$artistId = 137938148
$artistName = ([char]0x9673) + ([char]0x5955) + ([char]0x8FC5)
$artistToken = ([char]0x5955) + ([char]0x8FC5)

function Get-NormalizedTitle([string]$Title) {
  if (-not $Title) { return '' }
  return (($Title.ToLowerInvariant() -replace '\s+', '') -replace '[()\[\]{}\-_.!?/]+', '')
}

function Get-Edition([string]$Album, [string]$Track) {
  $value = "$Album $Track"
  if ($value -match '(?i)live|演唱會|演唱会|concert|拉闊|第三類接觸|third encounter|duo concert') { return 'live' }
  if ($Album -match '(?i)- single$| - single$') { return 'single' }
  if ($value -match '(?i)remaster|remix|special|deluxe|2nd edition|bonus|重製|重制|混音') { return 'special' }
  if ($Album -match '(?i)- ep$| - ep$') { return 'special' }
  return 'studio'
}

$artistUrl = "https://itunes.apple.com/lookup?id=$artistId&entity=album&limit=2000&country=$Country"
$artistResponse = Invoke-RestMethod -Uri $artistUrl -TimeoutSec 120
$collections = @($artistResponse.results | Where-Object {
  $_.wrapperType -eq 'collection' -and $_.collectionId -and $_.artistName -match $artistToken
})

$tracks = @()
foreach ($collection in $collections) {
  $url = "https://itunes.apple.com/lookup?id=$($collection.collectionId)&entity=song&limit=200&country=$Country"
  $response = Invoke-RestMethod -Uri $url -TimeoutSec 120
  $tracks += @($response.results | Where-Object {
    $_.wrapperType -eq 'track' -and $_.trackName -and $_.trackId -and $_.artistName -match $artistToken
  } | ForEach-Object {
    [pscustomobject]@{
      title = [string]$_.trackName
      edition = Get-Edition ([string]$_.collectionName) ([string]$_.trackName)
      album = [string]$_.collectionName
      year = if ($_.releaseDate) { ([datetime]$_.releaseDate).Year } else { $null }
      trackId = [int64]$_.trackId
      collectionId = [int64]$_.collectionId
      cover = (([string]$_.artworkUrl100) -replace '100x100bb', '600x600bb')
      preview = if ($_.previewUrl) { [string]$_.previewUrl } else { $null }
      storeUrl = [string]$_.trackViewUrl
      trackArtist = [string]$_.artistName
      normalizedTitle = Get-NormalizedTitle $_.trackName
    }
  })
}

# Instrumental-only listings are not vocal song candidates.
$tracks = @($tracks | Where-Object { $_.title -notmatch '纯音乐|純音樂' })

# Prefer the Chinese 2010 Duo Concert release when the English listing repeats it.
$preferredDuoKeys = @{}
$tracks | Where-Object { $_.album -eq '陳奕迅2010 Duo演唱會' } | ForEach-Object {
  $key = (($_.normalizedTitle -replace 'live$', '') -replace '[^\p{L}\p{N}]', '')
  $preferredDuoKeys[$key] = $true
}
$tracks = @($tracks | Where-Object {
  if ($_.album -notlike 'Eason Chan Duo Concert 2010, Vol.*') { return $true }
  $key = (($_.normalizedTitle -replace 'live$', '') -replace '[^\p{L}\p{N}]', '')
  return -not $preferredDuoKeys.ContainsKey($key)
})

# A plain single that duplicates a studio track adds no new version.
$studioKeys = @{}
$tracks | Where-Object { $_.edition -eq 'studio' } | ForEach-Object {
  $key = ($_.normalizedTitle -replace '[^\p{L}\p{N}]', '')
  $studioKeys[$key] = $true
}
$tracks = @($tracks | Where-Object {
  if ($_.edition -ne 'single') { return $true }
  if ($_.title -match '(?i)live|remix|reimagined|remaster|acoustic|demo|air|version|现场|現場|混音|重制|重製|重唱|重新演绎|重新演繹|国语|國語|粤语|粵語') { return $true }
  $key = ($_.normalizedTitle -replace '[^\p{L}\p{N}]', '')
  return -not $studioKeys.ContainsKey($key)
})

# Compilation duplicates collapse, while each official live or special release remains visible.
$unique = [System.Collections.Generic.List[object]]::new()
$seen = @{}
foreach ($track in ($tracks | Sort-Object year, collectionId, trackId)) {
  $key = if ($track.edition -in @('live', 'special')) {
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
  artist = $artistName
  artistId = $artistId
  generatedAt = (Get-Date).ToUniversalTime().ToString('o')
  source = 'Apple Music iTunes Search API'
  sourceCountry = $Country
  rules = [ordered]@{
    include = @('official studio albums', 'official live releases', 'official singles and EPs', 'remasters, remixes and special editions', 'collaborations performed by the artist')
    exclude = @('compilation duplicates', 'tracks not credited to the artist')
    preserve = @('same title across studio and live editions', 'different official live releases', 'remasters, remixes and special editions')
  }
  counts = [ordered]@{
    collections = $collections.Count
    fetched = $tracks.Count
    unique = $unique.Count
    studio = @($unique | Where-Object edition -eq 'studio').Count
    live = @($unique | Where-Object edition -eq 'live').Count
    single = @($unique | Where-Object edition -eq 'single').Count
    special = @($unique | Where-Object edition -eq 'special').Count
  }
  collectionsFetched = @($collections | Sort-Object releaseDate, collectionId | Select-Object collectionId, collectionName, releaseDate, trackCount, artistName)
  tracks = $unique
}

$parent = Split-Path $OutputPath -Parent
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$json = $result | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($OutputPath, $json + "`n", [System.Text.UTF8Encoding]::new($false))
Write-Output "collections=$($collections.Count) fetched=$($tracks.Count) unique=$($unique.Count) output=$OutputPath"
