package com.studycenter.app

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridgePlugin : Plugin() {

    @PluginMethod
    fun refreshWidgets(call: PluginCall) {
        try {
            val appContext = context.applicationContext
            val appWidgetManager = AppWidgetManager.getInstance(appContext)
            val providers = listOf(
                StudyCenterWidgetProvider::class.java,
                StudyCenterTodayWidgetProvider::class.java
            )

            for (providerClass in providers) {
                val widgetComponent = ComponentName(appContext, providerClass)
                val appWidgetIds = appWidgetManager.getAppWidgetIds(widgetComponent)

                if (appWidgetIds.isNotEmpty()) {
                    val updateIntent = Intent(appContext, providerClass).apply {
                        action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                        putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, appWidgetIds)
                    }
                    appContext.sendBroadcast(updateIntent)
                }
            }

            call.resolve()
        } catch (e: Exception) {
            call.reject("No se pudieron actualizar los widgets", e)
        }
    }
}
