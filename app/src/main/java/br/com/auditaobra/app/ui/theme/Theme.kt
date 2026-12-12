package br.com.auditaobra.app.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val LightColorScheme = lightColorScheme(
    primary = EmeraldDeep,
    onPrimary = CardBg,
    primaryContainer = EmeraldLight,
    onPrimaryContainer = TealDeep,
    secondary = SlateDark,
    onSecondary = CardBg,
    secondaryContainer = AppBg,
    onSecondaryContainer = SlateDark,
    tertiary = GoldAccent,
    background = AppBg,
    onBackground = SlateDark,
    surface = CardBg,
    onSurface = SlateDark,
    surfaceVariant = AppBg,
    onSurfaceVariant = SlateMuted,
    outline = BorderSubtle
)

@Composable
fun AuditaObraTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = LightColorScheme
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = false
            WindowCompat.getInsetsController(window, view).isAppearanceLightNavigationBars = true
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
