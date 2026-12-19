<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Api\Admin\CustomerController as AdminCustomerController;

/**
 * SuperAdmin Client / Patient Directory & Account Oversight Controller.
 * Inherits read-only directory, stats, show, and full accountDetails from Admin CustomerController.
 */
class CustomerManagementController extends AdminCustomerController
{
}
