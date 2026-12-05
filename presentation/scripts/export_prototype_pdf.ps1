$ErrorActionPreference = "Stop"

$presDir = Split-Path -Parent $PSScriptRoot
$pptxPath = Join-Path $presDir "VAK-GMP_Prototype_Submission.pptx"
$pdfPath = Join-Path $presDir "VAK-GMP_Prototype_Submission.pdf"
$auditDir = Join-Path $presDir "audit_prototype_slides"

New-Item -ItemType Directory -Force -Path $auditDir | Out-Null
Get-ChildItem $auditDir -Filter "*.png" -ErrorAction SilentlyContinue | Remove-Item -Force

if (-not (Test-Path $pptxPath)) {
    throw "PPTX not found at $pptxPath"
}

$pp = $null
$pres = $null
try {
    $pp = New-Object -ComObject PowerPoint.Application
    $pres = $pp.Presentations.Open($pptxPath, $true, $false, $false)
    # 32 = ppSaveAsPDF
    $pres.SaveAs($pdfPath, 32)
}
finally {
    if ($pres -ne $null) {
        try { $pres.Close() } catch {}
    }
    if ($pp -ne $null) {
        try { $pp.Quit() } catch {}
    }
    [System.GC]::Collect()
    [System.GC]::WaitForPendingFinalizers()
}

if (-not (Test-Path $pdfPath)) {
    throw "PDF export failed: $pdfPath not created"
}

$pdfInfo = Get-Item $pdfPath
$pdfMb = [math]::Round($pdfInfo.Length / 1MB, 3)
Write-Host "Exported PDF: $($pdfInfo.FullName) ($pdfMb MB / $($pdfInfo.Length) bytes)"
if ($pdfInfo.Length -ge 4.8MB) {
    throw "PDF size check failed: $pdfMb MB exceeds 4.8 MB limit!"
}

$outPrefix = Join-Path $auditDir "slide"
& pdftoppm -png -r 150 $pdfPath $outPrefix
if ($LASTEXITCODE -ne 0) {
    throw "pdftoppm failed with exit code $LASTEXITCODE"
}

Get-ChildItem $auditDir -Filter "slide-*.png" | ForEach-Object {
    if ($_.Name -match "^slide-(\d)\.png$") {
        $newName = "slide-0$($Matches[1]).png"
        Rename-Item $_.FullName $newName -Force
    }
}

Get-ChildItem $auditDir -Filter "*.png" | Sort-Object Name | Select-Object Name, Length | Format-Table -AutoSize
