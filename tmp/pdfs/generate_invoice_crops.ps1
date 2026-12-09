Add-Type -AssemblyName System.Drawing

$outputDirectory = Join-Path (Get-Location) 'tmp\pdfs\invoice-product-crops'
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null

function Save-ProductCrop($name, $page, $x, $y, $width, $height) {
  $sourcePath = Join-Path (Get-Location) ("tmp\pdfs\zoomcat-{0:D3}.jpg" -f $page)
  if (!(Test-Path -LiteralPath $sourcePath)) { throw "Missing catalogue page render: $sourcePath" }
  $source = [System.Drawing.Bitmap]::FromFile($sourcePath)
  $canvas = [System.Drawing.Bitmap]::new(360, 360)
  $graphics = [System.Drawing.Graphics]::FromImage($canvas)
  $graphics.Clear([System.Drawing.Color]::White)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $rect = [System.Drawing.Rectangle]::new($x, $y, $width, $height)
  $content = $source.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $scale = [Math]::Min(330 / $content.Width, 330 / $content.Height)
  $drawWidth = [int][Math]::Round($content.Width * $scale)
  $drawHeight = [int][Math]::Round($content.Height * $scale)
  $drawX = [int][Math]::Floor((360 - $drawWidth) / 2)
  $drawY = [int][Math]::Floor((360 - $drawHeight) / 2)
  $graphics.DrawImage($content, $drawX, $drawY, $drawWidth, $drawHeight)
  $targetPath = Join-Path $outputDirectory ($name + '.jpg')
  $canvas.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $content.Dispose(); $graphics.Dispose(); $canvas.Dispose(); $source.Dispose()
}

function Save-PageProductCrop($name, $pageFile, $x, $y, $width, $height) {
  $sourcePath = Join-Path (Get-Location) ("tmp\pdfs\{0}" -f $pageFile)
  if (!(Test-Path -LiteralPath $sourcePath)) { throw "Missing catalogue page render: $sourcePath" }
  $source = [System.Drawing.Bitmap]::FromFile($sourcePath)
  $canvas = [System.Drawing.Bitmap]::new(360, 360)
  $graphics = [System.Drawing.Graphics]::FromImage($canvas)
  $graphics.Clear([System.Drawing.Color]::White)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $rect = [System.Drawing.Rectangle]::new($x, $y, $width, $height)
  $content = $source.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $scale = [Math]::Min(330 / $content.Width, 330 / $content.Height)
  $drawWidth = [int][Math]::Round($content.Width * $scale)
  $drawHeight = [int][Math]::Round($content.Height * $scale)
  $drawX = [int][Math]::Floor((360 - $drawWidth) / 2)
  $drawY = [int][Math]::Floor((360 - $drawHeight) / 2)
  $graphics.DrawImage($content, $drawX, $drawY, $drawWidth, $drawHeight)
  $targetPath = Join-Path $outputDirectory ($name + '.jpg')
  $canvas.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $content.Dispose(); $graphics.Dispose(); $canvas.Dispose(); $source.Dispose()
}

# Catalogue product photographs; the image cells are cropped from the supplied PDF renders.
Save-ProductCrop 'sge21012-lgry' 97 1086 420 116 71
Save-ProductCrop 'sge21055-wht' 103 1086 80 116 120
Save-ProductCrop 'sge22006-bge' 101 1086 520 116 84
Save-ProductCrop 'sge22006-dgry' 101 1086 773 116 106
Save-ProductCrop 'sge22020-nblu' 102 1086 690 116 98
Save-ProductCrop 'sge22020-wht' 103 1086 80 116 120
Save-ProductCrop 'sge22024-olv' 103 1086 298 116 118

Save-ProductCrop 'hgr10501-boys-rdbk' 87 1086 684 116 139
Save-ProductCrop 'hgr10501-gents-blbk' 88 1086 177 116 125
Save-ProductCrop 'hgr10501-gents-rdbk' 88 1086 365 116 130
Save-ProductCrop 'hgr10509-blbk' 89 1086 389 116 133
Save-ProductCrop 'hgr10509-rdbk' 89 1086 542 116 125
Save-ProductCrop 'hgr10523-blbk' 91 1086 436 116 126
Save-ProductCrop 'hgr10523-rdbk' 91 1086 588 116 126

Save-PageProductCrop 'wgp53410-olv-catalog' 'cat-10-010.jpg' 849 59 91 112
Save-PageProductCrop 'wlr72048-mros-catalog' 'cat-153-153.jpg' 847 520 98 90

Get-ChildItem -LiteralPath $outputDirectory | Select-Object Name,Length
