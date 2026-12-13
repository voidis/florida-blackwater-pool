param(
  [Parameter(Mandatory=$true)][string]$src,
  [Parameter(Mandatory=$true)][string]$dst,
  [int]$w = 1280,
  [int]$x = 0,
  [int]$y = 0,
  [int]$cw = 0,
  [int]$ch = 0,
  [int]$quality = 82
)
Add-Type -AssemblyName System.Drawing
$path = (Resolve-Path $src).Path
$img = [System.Drawing.Image]::FromFile($path)
try {
  if ($cw -le 0) { $cw = $img.Width }
  if ($ch -le 0) { $ch = $img.Height }
  $h = [int]($ch * $w / $cw)
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $srcRect = New-Object System.Drawing.Rectangle $x, $y, $cw, $ch
    $dstRect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
    $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  } finally { $g.Dispose() }
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $enc = New-Object System.Drawing.Imaging.EncoderParameters 1
  $enc.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $quality
  $bmp.Save($dst, $codec, $enc)
  $bmp.Dispose()
  Write-Output "wrote $dst ($w x $h)"
} finally { $img.Dispose() }
