<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SystemSettingController extends Controller
{
    /**
     * Get global clinical service GST percentage.
     */
    public function getGstSetting(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => [
                'service_gst_percentage' => SystemSetting::getServiceGstPercentage(),
            ],
        ]);
    }

    /**
     * Update global clinical service GST percentage (SuperAdmin only).
     */
    public function updateGstSetting(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'service_gst_percentage' => ['required', 'numeric', 'min:0', 'max:100'],
        ], [
            'service_gst_percentage.required' => 'Please enter a valid GST percentage.',
            'service_gst_percentage.numeric' => 'GST percentage must be a numeric value.',
            'service_gst_percentage.min' => 'GST percentage cannot be negative.',
            'service_gst_percentage.max' => 'GST percentage cannot exceed 100%.',
        ]);

        $gstPct = round((float) $validated['service_gst_percentage'], 2);
        SystemSetting::setValue(SystemSetting::KEY_SERVICE_GST, number_format($gstPct, 2, '.', ''));

        return response()->json([
            'success' => true,
            'message' => "Clinical Service GST updated to {$gstPct}% successfully.",
            'data' => [
                'service_gst_percentage' => $gstPct,
            ],
        ]);
    }
}
