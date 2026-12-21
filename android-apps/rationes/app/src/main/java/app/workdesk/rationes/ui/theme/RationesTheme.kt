package app.workdesk.rationes.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val RationesLight = lightColorScheme(
    primary = Color(0xFF137333),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFCEEAD6),
    onPrimaryContainer = Color(0xFF062E14),
    secondaryContainer = Color(0xFFEDF4EE),
    background = Color(0xFFF6F9F6),
    surface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFFEDF4EE),
    outlineVariant = Color(0xFFCFE0D3),
)

private val RationesDark = darkColorScheme(
    primary = Color(0xFF81C995),
    onPrimary = Color(0xFF063216),
    primaryContainer = Color(0xFF0D5524),
    onPrimaryContainer = Color(0xFFCEEAD6),
    background = Color(0xFF101512),
    surface = Color(0xFF161D19),
    surfaceVariant = Color(0xFF1F2923),
)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun RationesTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialExpressiveTheme(
        colorScheme = if (darkTheme) RationesDark else RationesLight,
        motionScheme = MotionScheme.expressive(),
        shapes = Shapes(
            small = RoundedCornerShape(10.dp),
            medium = RoundedCornerShape(16.dp),
            large = RoundedCornerShape(24.dp),
            extraLarge = RoundedCornerShape(28.dp),
        ),
        content = content,
    )
}
