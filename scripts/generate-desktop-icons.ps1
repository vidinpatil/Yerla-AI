param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class YerlaIconNative {
  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool DestroyIcon(IntPtr hIcon);
}
"@

function New-RoundedRectanglePath {
  param(
    [System.Drawing.RectangleF]$Rect,
    [float]$Radius
  )

  $diameter = $Radius * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($Rect.X, $Rect.Y, $diameter, $diameter, 180, 90)
  $path.AddArc($Rect.Right - $diameter, $Rect.Y, $diameter, $diameter, 270, 90)
  $path.AddArc($Rect.Right - $diameter, $Rect.Bottom - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($Rect.X, $Rect.Bottom - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-YerlaBitmap {
  param([int]$Size)

  $bitmap = New-Object System.Drawing.Bitmap $Size, $Size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $outerRect = New-Object System.Drawing.RectangleF ($Size * 0.08), ($Size * 0.08), ($Size * 0.84), ($Size * 0.84)
    $innerRect = New-Object System.Drawing.RectangleF ($Size * 0.16), ($Size * 0.16), ($Size * 0.68), ($Size * 0.68)
    $shadowRect = New-Object System.Drawing.RectangleF ($Size * 0.12), ($Size * 0.14), ($Size * 0.76), ($Size * 0.76)

    $shadowPath = New-RoundedRectanglePath -Rect $shadowRect -Radius ($Size * 0.18)
    $shadowBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(110, 0, 0, 0))
    $graphics.FillPath($shadowBrush, $shadowPath)
    $shadowBrush.Dispose()
    $shadowPath.Dispose()

    $outerPath = New-RoundedRectanglePath -Rect $outerRect -Radius ($Size * 0.2)
    $outerBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
      (New-Object System.Drawing.PointF 0, 0),
      (New-Object System.Drawing.PointF $Size, $Size),
      [System.Drawing.Color]::FromArgb(255, 8, 12, 16),
      [System.Drawing.Color]::FromArgb(255, 20, 30, 26)
    )
    $graphics.FillPath($outerBrush, $outerPath)

    $innerPath = New-RoundedRectanglePath -Rect $innerRect -Radius ($Size * 0.16)
    $innerBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
      (New-Object System.Drawing.PointF ($Size * 0.2), ($Size * 0.12)),
      (New-Object System.Drawing.PointF ($Size * 0.82), ($Size * 0.88)),
      [System.Drawing.Color]::FromArgb(255, 16, 185, 129),
      [System.Drawing.Color]::FromArgb(255, 8, 122, 92)
    )
    $graphics.FillPath($innerBrush, $innerPath)

    $highlightRect = New-Object System.Drawing.RectangleF ($Size * 0.22), ($Size * 0.18), ($Size * 0.40), ($Size * 0.18)
    $highlightBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(55, 255, 255, 255))
    $graphics.FillEllipse($highlightBrush, $highlightRect)

    $fontSize = [float]($Size * 0.38)
    $font = New-Object System.Drawing.Font("Segoe UI", $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(245, 252, 250))
    $stringFormat = New-Object System.Drawing.StringFormat
    $stringFormat.Alignment = [System.Drawing.StringAlignment]::Center
    $stringFormat.LineAlignment = [System.Drawing.StringAlignment]::Center
    $graphics.DrawString("Y", $font, $textBrush, (New-Object System.Drawing.RectangleF 0, ($Size * 0.01), $Size, $Size), $stringFormat)

    $textBrush.Dispose()
    $font.Dispose()
    $stringFormat.Dispose()
    $highlightBrush.Dispose()
    $innerBrush.Dispose()
    $innerPath.Dispose()
    $outerBrush.Dispose()
    $outerPath.Dispose()
  } finally {
    $graphics.Dispose()
  }

  return $bitmap
}

$iconsDir = Join-Path $ProjectRoot "src-tauri\\icons"
New-Item -ItemType Directory -Force -Path $iconsDir | Out-Null

$pngTargets = @(
  @{ Size = 512; Path = (Join-Path $ProjectRoot "icon.png") },
  @{ Size = 256; Path = (Join-Path $iconsDir "128x128@2x.png") },
  @{ Size = 128; Path = (Join-Path $iconsDir "128x128.png") },
  @{ Size = 32; Path = (Join-Path $iconsDir "32x32.png") }
)

foreach ($target in $pngTargets) {
  $bitmap = New-YerlaBitmap -Size $target.Size
  try {
    $bitmap.Save($target.Path, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bitmap.Dispose()
  }
}

$icoBitmap = New-YerlaBitmap -Size 256
try {
  $iconHandle = $icoBitmap.GetHicon()
  $icon = [System.Drawing.Icon]::FromHandle($iconHandle)
  $iconPath = Join-Path $iconsDir "icon.ico"
  $stream = [System.IO.File]::Create($iconPath)
  try {
    $icon.Save($stream)
  } finally {
    $stream.Dispose()
    $icon.Dispose()
    [YerlaIconNative]::DestroyIcon($iconHandle) | Out-Null
  }
} finally {
  $icoBitmap.Dispose()
}

Write-Output "Generated desktop icons in $iconsDir"
