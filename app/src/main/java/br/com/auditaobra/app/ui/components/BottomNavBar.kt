package br.com.auditaobra.app.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.ui.theme.*
import br.com.auditaobra.app.ui.viewmodel.AppTab

@Composable
fun BottomNavBar(
    currentTab: AppTab,
    onTabSelected: (AppTab) -> Unit,
    openAlertsCount: Int = 0,
    modifier: Modifier = Modifier
) {
    NavigationBar(
        containerColor = CardBg,
        tonalElevation = 8.dp,
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
    ) {
        val tabs = listOf(
            Triple(AppTab.DASHBOARD, Icons.Filled.Dashboard, Icons.Outlined.Dashboard),
            Triple(AppTab.RECIBO, Icons.Filled.ReceiptLong, Icons.Outlined.ReceiptLong),
            Triple(AppTab.AUDITAR, Icons.Filled.VerifiedUser, Icons.Outlined.VerifiedUser),
            Triple(AppTab.ASSISTENTE, Icons.Filled.AutoAwesome, Icons.Outlined.AutoAwesome),
            Triple(AppTab.CONQUISTAS, Icons.Filled.EmojiEvents, Icons.Outlined.EmojiEvents)
        )

        tabs.forEach { (tab, selectedIcon, unselectedIcon) ->
            val isSelected = currentTab == tab
            NavigationBarItem(
                selected = isSelected,
                onClick = { onTabSelected(tab) },
                icon = {
                    BadgedBox(
                        badge = {
                            if (tab == AppTab.AUDITAR && openAlertsCount > 0) {
                                Badge(
                                    containerColor = StatusRed,
                                    contentColor = Color.White
                                ) {
                                    Text(
                                        text = openAlertsCount.toString(),
                                        fontSize = 10.sp
                                    )
                                }
                            }
                        }
                    ) {
                        Icon(
                            imageVector = if (isSelected) selectedIcon else unselectedIcon,
                            contentDescription = tab.label
                        )
                    }
                },
                label = {
                    Text(
                        text = tab.label,
                        fontSize = 11.sp,
                        maxLines = 1
                    )
                },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = EmeraldDeep,
                    selectedTextColor = EmeraldDeep,
                    unselectedIconColor = SlateMuted,
                    unselectedTextColor = SlateMuted,
                    indicatorColor = EmeraldLight
                ),
                modifier = Modifier.testTag("nav_item_${tab.id}")
            )
        }
    }
}
