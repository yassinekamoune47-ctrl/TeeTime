<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\HttpException;

/** Use only with application-authored messages intended for the interface. */
final class PublicApiException extends HttpException {}
